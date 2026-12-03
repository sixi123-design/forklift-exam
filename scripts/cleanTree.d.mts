export function isClean(porcelain: string): boolean;
export function onMain(branch: string): boolean;
export function blockReason(git?: (cmd: string) => string): string | null;
