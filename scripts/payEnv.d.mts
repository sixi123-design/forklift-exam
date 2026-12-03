export const PAY_KEYS: string[];
export function missingPay(env: Record<string, string | undefined>): string[];
export function buildEnv(cwd?: string): Promise<Record<string, string>>;
export function testPayAllowed(argv?: string[]): boolean;
