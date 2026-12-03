// @types/node를 새로 깔지 않으려고, 테스트에서 쓰는 만큼만 선언한다.
declare module 'node:fs' {
  export function readFileSync(path: string | URL, encoding: string): string;
  export function readdirSync(path: string): string[];
  export function mkdtempSync(prefix: string): string;
  export function writeFileSync(path: string, data: string): void;
}
declare module 'node:os' {
  export function tmpdir(): string;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
}
declare const process: { env: Record<string, string | undefined> };
