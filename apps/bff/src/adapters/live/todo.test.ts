import { describe, expect, it } from "vitest";
import { isTodo, linkOf, redact, stepsOf, todoFields, whereOf } from "./todo.js";
import { toDecision } from "./decisions.js";

describe("T-53 to-do classification", () => {
  it("an instruction is a to-do, a question is not", () => {
    expect(isTodo("Add a new Apify token. Put it in ~/.config/jobs/apify.env.", "")).toBe(true);
    expect(isTodo("Turn on the Mac and keep it awake.", "")).toBe(true);
    expect(isTodo("Delete the main branch?", "")).toBe(false);
    expect(isTodo("Which plan should it use?", "")).toBe(false);
  });
  it("context first, then the instruction, is still a to-do; a question anywhere is not", () => {
    expect(isTodo("The token is rejected. Make a new token in the console, put it on the server, and restart.", "")).toBe(true);
    expect(isTodo("Billing failed or the limit is reached. Fix the billing in GitHub.", "")).toBe(true);
    expect(isTodo("The dev server has no data. Add it there, or give the build access?", "")).toBe(false);
    expect(isTodo("The build is red. Nothing else waits.", "")).toBe(false);
    expect(isTodo("Open https://example.invalid/a?b=1 and add the record.", "")).toBe(true);
    expect(isTodo("Approve the rename to quill-api.", "")).toBe(false);
  });
  it("reads Where: and Link: lines from the notes, and nothing else there", () => {
    const notes = "Files: src/tools/apify.ts\nWhere: `~/.config/jobs/apify.env`\nLink: https://example.invalid/tokens";
    expect(todoFields("Make a new token in the console. Put it on the server.", notes)).toMatchObject({ url: "https://example.invalid/tokens", where: "~/.config/jobs/apify.env" });
    const f = todoFields("Make a new token. Put it on the server.", "Files: src/tools/apify.ts, /etc/x.conf");
    expect(f.where).toBeUndefined();
    expect(f.url).toBeUndefined();
  });
  it("a to-do's title is redacted too", () => {
    const tok = "ghp_abcdefghijklmnopqrstuvwxyz0123";
    const row = { task: "T-3", title: `Rotate ${tok}`, status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes: "", blocker: "needs founder: Make a new token. Put it in ~/.config/x/y.env." };
    const d = toDecision("jobs", row, Date.parse("2026-12-07T00:00:00Z"));
    expect(d?.kind).toBe("todo");
    expect(d?.title).not.toContain(tok);
  });
  it("an explicit kind=todo marker wins, in the blocker or the notes", () => {
    expect(isTodo("kind=todo Which of these?", "")).toBe(true);
    expect(isTodo("Which of these?", "Why: x\nkind=todo")).toBe(true);
  });
  it("steps are sentences, at most 5", () => {
    expect(stepsOf("Open the page. Click New. Copy the value.")).toEqual(["Open the page.", "Click New.", "Copy the value."]);
    const s = stepsOf("One. Two. Three. Four. Five. Six. Seven.");
    expect(s).toHaveLength(5);
    expect(s[4]).toBe("Five. Six. Seven.");
  });
  it("takes the first link and drops trailing punctuation; none is fine", () => {
    expect(linkOf("Go to https://example.invalid/keys/new. Then https://other.invalid")).toBe("https://example.invalid/keys/new");
    expect(linkOf("No link here")).toBeUndefined();
  });
  it("a named service with no link in the text gets its public page", () => {
    expect(linkOf("Billing failed. Fix the billing in GitHub.")).toBe("https://github.com/settings/billing");
    expect(linkOf("Make a new token in the Apify console.")).toBe("https://console.apify.com/settings/integrations");
    expect(linkOf("Put an access key for the AWS account on the server.")).toBe("https://console.aws.amazon.com/");
    expect(linkOf("Go to https://example.invalid/x, not AWS.")).toBe("https://example.invalid/x");
    expect(linkOf("Add a read-only GitHub token to the repo's CI settings.")).toBe("https://github.com/settings/personal-access-tokens");
  });
  it("names where a key goes", () => {
    expect(whereOf("Put it in ~/.config/jobs/apify.env as APIFY_TOKEN.")).toBe("~/.config/jobs/apify.env");
    expect(whereOf("Run `tracker unblock T-9` after.")).toBe("tracker unblock T-9");
    expect(whereOf("Open https://example.invalid/a/b and click.")).toBeUndefined();
  });
  it("never carries a token-shaped value", () => {
    const secret = "sk-abcdefghijklmnopqrstuvwxyz0123456789";
    expect(redact(`Use ${secret} here`)).not.toContain(secret);
    const f = todoFields(`Put the key ${secret} in ~/.config/x/y.env. Done.`);
    expect(JSON.stringify(f)).not.toContain(secret);
    expect(redact("See https://example.invalid/docs/getting-started")).toContain("https://example.invalid/docs/getting-started");
    const longSlug = "https://example.invalid/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens";
    expect(redact(`See ${longSlug}`)).toBe(`See ${longSlug}`);
    expect(redact("Go to https://u:p@ss@example.invalid/a")).toBe("Go to https://example.invalid/a");
    expect(redact("Set postgres://admin:s3cretpw@db.invalid/app in the env.")).toBe("Set postgres://db.invalid/app in the env.");
  });
  it("T-80 strips query values from the link and the steps", () => {
    const secret = "hunter2hunter2";
    const f = todoFields(`Open https://example.invalid/setup?token=${secret}&x=1#key=${secret} and paste the key. Done.`);
    expect(f.url).toBe("https://example.invalid/setup?x=1");
    expect(JSON.stringify(f)).not.toContain(secret);
    expect(f.steps?.[0]).toContain("https://example.invalid/setup?x=1 and paste");
    const n = todoFields("Make a token.", `Link: https://example.invalid/t?access_token=${secret}`);
    expect(n.url).toBe("https://example.invalid/t");
    expect(redact(`Go to https://u:${secret}@example.invalid/a.`)).toBe("Go to https://example.invalid/a.");
  });
  it("T-80 redacts a secret-shaped value in a URL path", () => {
    const key = "AKIAIOSFODNN7EXAMPLE";
    const long = "a".repeat(40);
    const f = todoFields(`Open https://example.invalid/keys/${key}/edit and https://example.invalid/k/${long}. Done.`);
    expect(JSON.stringify(f)).not.toContain(key);
    expect(JSON.stringify(f)).not.toContain(long);
    expect(f.url).toBe("https://example.invalid/keys/hidden/edit");
    expect(redact("See https://example.invalid/keys/sk-abcdefghijklmnop")).not.toContain("sk-abcdef");
  });
  it("T-80 links the named service, not a loose word", () => {
    expect(linkOf("Update the meta description in the Vercel settings.")).toBe("https://vercel.com/dashboard");
    expect(linkOf("Add the app in Meta Developers.")).toBe("https://developers.facebook.com/apps/");
    expect(linkOf("Connect WhatsApp.")).toBe("https://developers.facebook.com/apps/");
    expect(linkOf("Fix the meta tags.")).toBeUndefined();
  });
  it("T-80 a choice with ' or ' between two actions is not a to-do", () => {
    expect(isTodo("Keep the old runner or move to the new one", "")).toBe(false);
    expect(isTodo("Make a token or ask for one", "")).toBe(false);
    expect(isTodo("Open the page or the app. Paste the key.", "")).toBe(true);
    expect(isTodo("Paste the error log or test output into the issue.", "")).toBe(true);
    expect(isTodo("Add the key or log file to the env.", "")).toBe(true);
    expect(isTodo("Keep the old runner or move to the new one. Add the key to the env file.", "")).toBe(true);
  });
  it("hides a real-shaped AWS access key id (no separator) in steps, title and where", () => {
    for (const id of ["AKIAIOSFODNN7EXAMPLE", "ASIAIOSFODNN7EXAMPLE"]) {
      const row = { task: "T-4", title: `Rotate ${id}`, status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes: "", blocker: `needs founder: Delete the key ${id}. Put the new one in \`${id}\`.` };
      const d = toDecision("jobs", row, Date.parse("2026-12-07T00:00:00Z"));
      expect(d?.kind).toBe("todo");
      expect(d?.title).not.toContain(id);
      expect(JSON.stringify(d?.steps)).not.toContain(id);
      expect(d?.where).toBe("[hidden]");
      expect(d?.title).toBe("Rotate [hidden]");
      expect(redact(`key ${id}.`)).toBe("key [hidden].");
      expect(redact(`remove ${id}_old and old_${id}`)).toBe("remove [hidden]_old and old_[hidden]");
      expect(redact("AKIA_abcdefghijkl")).toBe("[hidden]");
      expect(redact(`KEY${id}`)).toBe("KEY[hidden]");
    }
  });
  it("toDecision builds a todo row with steps, link and where", () => {
    const row = { task: "T-9", title: "New token", status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes: "", blocker: "needs founder: Make a token at https://example.invalid/tokens. Put it in ~/.config/jobs/apify.env." };
    const d = toDecision("jobs", row, Date.parse("2026-12-07T00:00:00Z"));
    expect(d).toMatchObject({ kind: "todo", url: "https://example.invalid/tokens", where: "~/.config/jobs/apify.env" });
    expect(d?.steps).toHaveLength(2);
  });
  it("T-82 (1) a link keeps safe query params and a hash route, and drops secret ones", () => {
    expect(redact("Open https://console.example.invalid/iam/home?region=us-east-1#/users and look.")).toBe("Open https://console.example.invalid/iam/home?region=us-east-1#/users and look.");
    expect(redact("Go to https://x.invalid/a?token=abc123&page=2&api_key=zzz.")).toBe("Go to https://x.invalid/a?page=2.");
    expect(redact("Go to https://x.invalid/a?id=ghp_abcdefghijklmnopqrstuvwxyz0123&tab=1")).toBe("Go to https://x.invalid/a?tab=1");
    expect(redact("See https://x.invalid/cb#access_token=abc&state=ok")).toBe("See https://x.invalid/cb#state=ok");
    expect(redact("See https://x.invalid/app#/keys?secret=abc&view=all")).toBe("See https://x.invalid/app#/keys?view=all");
    expect(linkOf("Open https://console.example.invalid/iam/home?region=us-east-1#/users now")).toContain("region=us-east-1#/users");
    expect(todoFields("Open https://console.example.invalid/iam/home?region=us-east-1#/users. Add the user.").url).toBe("https://console.example.invalid/iam/home?region=us-east-1#/users");
  });
  it("T-82 (2) non-http links lose secret query values too", () => {
    expect(redact("Use postgres://db.invalid/app?password=hunter2&sslmode=require now")).toBe("Use postgres://db.invalid/app?sslmode=require now");
    expect(redact("Use redis://u:pw@cache.invalid:6379/0?db=1")).toBe("Use redis://cache.invalid:6379/0?db=1");
  });
  it("T-82 (3) userinfo with a quote or backtick in the password is removed", () => {
    expect(redact("Open https://admin:pa'ss@host.invalid/a now")).toBe("Open https://host.invalid/a now");
    expect(redact("Open https://admin:pa`ss@host.invalid/a now")).toBe("Open https://host.invalid/a now");
    expect(redact("Open https://admin:pa\"ss@host.invalid/a now")).toBe("Open https://host.invalid/a now");
  });
  it("T-82 (4) log in or sign up is one action, not a choice", () => {
    expect(isTodo("Log in or sign up to the dashboard, then paste the key.", "")).toBe(true);
    expect(isTodo("Sign in or sign up to the portal.", "")).toBe(true);
    expect(isTodo("Keep the old runner or move to the new one", "")).toBe(false);
  });
  it("T-82 (5) plain Meta links to the developer console, Meta description does not", () => {
    expect(linkOf("Log in to Meta and add the app.")).toBe("https://developers.facebook.com/apps/");
    expect(linkOf("Add a Meta description to the page.")).toBeUndefined();
    expect(linkOf("Fix the Meta tags and the meta data.")).toBeUndefined();
  });
  it("T-82 (6) a slash in the password does not keep the password", () => {
    expect(redact("Open https://u:p/ss@example.invalid/a now")).toBe("Open https://example.invalid/a now");
    expect(redact("Open https://u:p/ss@example.invalid/a?x=1")).toBe("Open https://example.invalid/a?x=1");
  });
  it("T-82 (6) an @ further down the path is not userinfo", () => {
    expect(redact("See https://www.npmjs.com/package/@types/node now.")).toBe("See https://www.npmjs.com/package/@types/node now.");
    expect(redact("Read https://medium.com/@someone/post-title today.")).toBe("Read https://medium.com/@someone/post-title today.");
    expect(redact("Open https://host.invalid:8080/a/@b now")).toBe("Open https://host.invalid:8080/a/@b now");
    expect(redact("Open https://u:hunter2hunter2@host.invalid/a/@b now")).toBe("Open https://host.invalid/a/@b now");
  });
  it("T-82 (1) a hash token holding a / and a malformed escaped key are dropped", () => {
    expect(redact("Open https://x.invalid/cb#access_token=ab/cd&state=ok now")).toBe("Open https://x.invalid/cb#state=ok now");
    expect(redact("Open https://x.invalid/a?t%6Fken%=hunter2hunter2&x=1 now")).toBe("Open https://x.invalid/a?x=1 now");
  });
  it("T-82 (1) a param whose value nests a query, and ticket or otp params, are dropped", () => {
    expect(redact("Open https://x.invalid/a?next=https://y.invalid/cb?token=hunter2&x=1 now")).toBe("Open https://x.invalid/a?x=1 now");
    expect(redact("Open https://x.invalid/a?next=%2Fcb%3Ftoken%3Dhunter2&x=1 now")).toBe("Open https://x.invalid/a?x=1 now");
    expect(redact("Open https://x.invalid/a?next=%2Fdashboard&ticket=ST-1234&otp=992211 now")).toBe("Open https://x.invalid/a?next=%2Fdashboard now");
  });
  it("T-82 (1) a hash route segment carrying a token, and pw, pin or hmac params, are dropped", () => {
    expect(redact("Open https://x.invalid/app#/cb/access_token=abc123&state=ok now")).toBe("Open https://x.invalid/app#/cb/state=ok now");
    expect(redact("Open https://x.invalid/app#/cb/id_token=abc123 now")).toBe("Open https://x.invalid/app#/cb/hidden now");
    expect(redact("Open https://u:p?ss2ss@host.invalid/a now")).toBe("Open https://host.invalid/a now");
    expect(redact("Open https://u:p#ss2ss@host.invalid/a now")).toBe("Open https://host.invalid/a now");
    expect(redact("Open https://u:p@x/y@host.invalid/a now")).toBe("Open https://host.invalid/a now");
    expect(redact("Use postgres://app:p?w@localhost:5432/app now")).toBe("Use postgres://localhost:5432/app now");
    expect(redact("Open https://x.invalid/a?pw=hunter2&user_pin=1234&hmac=ab12&shipping=fast now")).toBe("Open https://x.invalid/a?shipping=fast now");
  });
  it("T-82 (7) matrix params with a secret key are dropped", () => {
    expect(redact("Open https://x.invalid/a;jsessionid=abcdefsecret?x=1")).toBe("Open https://x.invalid/a?x=1");
    expect(redact("Open https://x.invalid/a;v=2/b")).toBe("Open https://x.invalid/a;v=2/b");
  });
  it("T-82 (8) an adverb between or and the verb still makes a choice", () => {
    expect(isTodo("Keep the old runner or just delete it", "")).toBe(false);
    expect(isTodo("Pay the bill, or else turn off the service", "")).toBe(false);
    expect(isTodo("Paste the error log or test output into the issue.", "")).toBe(true);
  });
  it("T-82 (9) doc ids and commit shas stay in known places on known hosts, key-shaped ones do not", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg";
    const sha = "0123456789abcdef0123456789abcdef01234567";
    expect(redact(`Open https://docs.google.com/document/d/${id}/edit now`)).toBe(`Open https://docs.google.com/document/d/${id}/edit now`);
    expect(redact(`Open https://drive.google.com/drive/folders/${id}`)).toBe(`Open https://drive.google.com/drive/folders/${id}`);
    expect(redact(`See https://github.com/acme/widgets/commit/${sha}.`)).toBe(`See https://github.com/acme/widgets/commit/${sha}.`);
    expect(redact(`See https://github.com/acme/widgets/blob/${sha}/README.md`)).toBe(`See https://github.com/acme/widgets/blob/${sha}/README.md`);
    expect(redact(`See https://example.invalid/commit/${sha}`)).toBe("See https://example.invalid/commit/hidden");
    expect(redact(`See https://github.com/acme/widgets/commit/ghp_abcdefghijklmnopqrstuvwxyz0123`)).toBe("See https://github.com/acme/widgets/commit/hidden");
    expect(redact(`See https://github.com/acme/${sha}/x`)).toBe("See https://github.com/acme/hidden/x");
  });
  it("T-83 (2) secret names match whole parts: authuser, design, signup, author, country_code stay", () => {
    expect(redact("Open https://x.invalid/a?authuser=1&design=b&signup=y&author=z&country_code=IN now")).toBe("Open https://x.invalid/a?authuser=1&design=b&signup=y&author=z&country_code=IN now");
    expect(redact("Open https://x.invalid/a?pw=1&pin=2&token=3&access_token=4&client_secret=5&api_key=6&accessToken=7&code=8&ok=1 now")).toBe("Open https://x.invalid/a?ok=1 now");
  });
  it("T-83 (3) a bare host after a password holding / ? # loses the password", () => {
    expect(redact("Use http://u:p/ss@localhost/a now")).toBe("Use http://localhost/a now");
    expect(redact("Use http://u:p?ss@intranet/a now")).toBe("Use http://intranet/a now");
    expect(redact("Use http://u:p#ss@localhost now")).toBe("Use http://localhost now");
  });
  it("T-83 (4) the Meta exclusion is case-insensitive and wider", () => {
    for (const t of ["Update the Meta Description", "Fix Meta Tags", "Add Meta keywords", "Write the META title", "Do the Meta-analysis", "Set meta data"]) expect(linkOf(t)).toBeUndefined();
    expect(linkOf("Renew the Meta token")).toBe("https://developers.facebook.com/apps/");
  });
  it("T-83 (5) a digit-leading password with / is stripped, host:port/path stays", () => {
    expect(redact("Open https://u:1234/5@host.invalid/a now")).toBe("Open https://host.invalid/a now");
    expect(redact("Open https://host.invalid:8080/path now")).toBe("Open https://host.invalid:8080/path now");
  });
  it("T-83 (6) an email or @handle later in the link does not replace the real host", () => {
    expect(redact("Open https://u:pw@host.invalid/a?email=me@x.invalid now")).toBe("Open https://host.invalid/a now");
    expect(redact("Open https://u:pw@host.invalid/a/@someone.invalid now")).toBe("Open [link hidden] now");
  });
  it("T-83 (7) a token with / inside a hash route segment is fully hidden", () => {
    const out = redact("Open https://x.invalid/app#/cb/access_token=abc/defgh&state=ok now");
    expect(out).not.toContain("defgh");
    expect(out).not.toContain("abc");
  });
  it("T-83 (8) a double-encoded nested redirect carrying a token is dropped", () => {
    const out = redact("Open https://x.invalid/a?next=https%253A%252F%252Fy.invalid%252Fcb%253Ftoken%253Dhunter2&ok=1 now");
    expect(out).toBe("Open https://x.invalid/a?ok=1 now");
  });
  it("T-83 (9) a comma before or keeps log in or sign up one action", () => {
    expect(isTodo("Log in, or sign up for the service.", "")).toBe(true);
  });
  it("T-83 (10) a valueless query part is dropped unless it is a plain lowercase word", () => {
    expect(redact("Open https://app.example.invalid/verify?9f8e7d6c5b4a to confirm")).toBe("Open https://app.example.invalid/verify to confirm");
    expect(redact("Open https://app.example.invalid/f?edit now")).toBe("Open https://app.example.invalid/f?edit now");
    expect(redact("Open https://app.example.invalid/f?raw&Ab12Cd34 now")).toBe("Open https://app.example.invalid/f?raw now");
  });
});

describe("T-83 lead review", () => {
  it("names beta dropped stay dropped unless known ordinary; host:port with a later @ keeps its host", () => {
    expect(redact("Open https://x.invalid/cb?authcode=q1&Code=q2&accesskey=q3&xsig=q4&authuser=0&zip_code=12345 now")).toBe("Open https://x.invalid/cb?authuser=0&zip_code=12345 now");
    expect(redact("Open https://host.invalid:8080/a?email=me@x.invalid now")).toBe("Open https://host.invalid:8080/a now");
    expect(redact("Open https://localhost:8080/a?email=me@x.invalid now")).toBe("Open https://localhost:8080/a now");
    expect(redact("Open https://u:1234/5@host.invalid/a now")).toBe("Open https://host.invalid/a now");
  });
  it("a password holding @host:port or @dotted.name goes whole; a bare host:port with an email in its query keeps its host; a literal % param stays", () => {
    expect(redact("Open https://u:p@a:1/x@host.invalid/a now")).toBe("Open [link hidden] now");
    expect(redact("Open https://u:p@ab.cd/x@host.invalid/a now")).toBe("Open [link hidden] now");
    expect(redact("Open http://jenkins:8080/job/a?by=me@x.invalid&y=1 now")).toBe("Open http://jenkins:8080/job/a?y=1 now");
    expect(redact("Open https://x.invalid/s?q=100%25 now")).toBe("Open https://x.invalid/s?q=100%25 now");
  });
  it("an oauth code param is still dropped, a country code is kept", () => {
    expect(redact("Open https://x.invalid/cb?oauth_code=q1w2e3&country_code=in now")).toBe("Open https://x.invalid/cb?country_code=in now");
  });
});

describe("T-84 ambiguous host:port and user:password links", () => {
  const hidden = (t: string): void => expect(redact(`Open ${t} now`)).toBe("Open [link hidden] now");
  it("(1) a bare-name host:port link with a dotted @name later in path or hash is not rewritten to another host", () => {
    for (const t of ["http://jenkins:8080/a/@b.c", "http://jenkins:8080/a#@b.c"]) {
      const out = redact(`Open ${t} now`);
      expect(out).not.toMatch(/^Open b\.c|https?:\/\/b\.c/);
      expect(out).toBe("Open [link hidden] now");
    }
  });
  it("(2) a digit-leading password with / before a bare host is not shown", () => {
    hidden("https://u:1234/5@localhost/a");
    expect(redact("Open http://localhost:3000/node_modules/@types/node now")).toBe("Open http://localhost:3000/node_modules/@types/node now");
  });
  it("(3) a double-encoded nested redirect with a bad escape at the end is still dropped", () => {
    const out = redact("Open https://x.invalid/a?next=%2574oken%253Dhunter2%25&y=1 now");
    expect(out).not.toContain("hunter2");
    expect(out).toBe("Open https://x.invalid/a?y=1 now");
  });
  it("(4) a dotted user name with a digit-leading password holding / does not keep the password", () => {
    hidden("https://first.last:1234/5@host.invalid/a");
    hidden("https://first.last:1234/5@localhost/a");
  });
  it("(5) a digit-led password holding ?k=v does not show the password", () => {
    hidden("https://u:12?k=v@host.invalid/a");
    expect(redact("Open https://host.invalid:8080/a?by=me@x.invalid&y=1 now")).toBe("Open https://host.invalid:8080/a?y=1 now");
  });
});

describe("T-85 userinfo shapes that slipped", () => {
  const hidden = (t: string): void => expect(redact(`Open ${t} now`)).toBe("Open [link hidden] now");
  it("(1) a digit-led password holding ?k=v with no path after the real host is hidden", () => {
    for (const t of ["https://u:12?k=v@host.invalid", "https://u:12?k=v@host.invalid?z=1", "https://u:12#k=v@host.invalid"]) {
      const out = redact(`Open ${t} now`);
      expect(out).not.toMatch(/k=v|:12/);
      hidden(t);
    }
  });
  it("(2) a bare-name host:port link with name@dotted inside a path or hash segment keeps its own host", () => {
    for (const t of ["http://jenkins:8080/a/me@x.invalid", "http://jenkins:8080/a#me@x.invalid", "http://jenkins:8080/a/me@x.invalid/b"]) {
      const out = redact(`Open ${t} now`);
      expect(out).not.toMatch(/^Open (?:https?:\/\/)?x\.invalid/);
      hidden(t);
    }
  });
});

describe("T-86 digit-led password with a path and @host in the query", () => {
  it("hides the whole link, path or not", () => {
    for (const t of ["https://u:12/x?k=v@host.invalid", "https://u:12/x/y?k=v@host.invalid/z", "https://u:12/x#k=v@host.invalid"]) {
      const out = redact(`see ${t} now`);
      expect(out).not.toMatch(/12|\/x|k=v/);
      expect(out).toBe("see [link hidden] now");
    }
  });
});
