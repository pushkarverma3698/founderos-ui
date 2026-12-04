export const DEFAULT_URL: string;
export const DEFAULT_SAY_CMD: string;
export const DEFAULT_TIMEOUT_S: number;
export const USAGE: string;
export const ACK: string;
export function isDone(input: { heard?: string | null; reply?: string | null; spoken?: string[] | null }): boolean;
export interface ProbeOptions { phrase: string; url: string; sayCmd: string; timeoutS: number; headless: boolean; help: boolean }
export interface ProbeResult { heard: string; reply: string; spoken: string[]; seconds: number }
export function parseArgs(argv: string[]): ProbeOptions;
export function buildResult(input: { heard?: string | null; reply?: string | null; spoken?: string[] | null; startedMs: number; endedMs: number }): { result: ProbeResult; problems: string[]; exitCode: 0 | 1 };
export function formatReport(r: { result: ProbeResult; problems: string[] }): string;
