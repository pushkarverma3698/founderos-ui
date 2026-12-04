# Spoken test of the live app (T-60)

`scripts/probe-voice.mjs` speaks a phrase into the real mic, taps the orb in headed Chrome and prints what the app heard, replied and spoke. Run it once after each deploy. It needs a Mac with Chrome, a mic and `say`; the VPS has none of these.

```bash
ssh -L 18790:127.0.0.1:8790 founderos-vps   # keep open in a second terminal
pnpm install --frozen-lockfile
node scripts/probe-voice.mjs "what needs me today"
```

Output:
```
heard:   <what the app transcribed>
reply:   <the answer shown on screen>
spoken:  "<each text passed to speechSynthesis.speak>"
seconds: <total run time>
OK
```
Exit 0 only when something was heard and something was spoken; 1 otherwise; 2 on bad arguments.

Options: `--url` (default `http://127.0.0.1:18790`), `--say-cmd` (default `say -v Rishi`), `--timeout` seconds (45), `--headless`.

Notes from the 2026-12-03 run: Chrome ignores `--use-file-for-fake-audio-capture` for SpeechRecognition (no-speech), so the phrase must play through speakers into the real mic. Mac TTS often misses very short words; use a full sentence. The decision logic lives in `scripts/probe-voice-lib.mjs` and is covered by `tests/probe-voice.test.ts`.
