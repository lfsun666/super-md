import path from 'path';

export function isPathInside(base: string, target: string): boolean {
  const resolved = path.resolve(target);
  return resolved.startsWith(path.resolve(base));
}

export function getRelativePath(base: string, target: string): string {
  return path.relative(base, target);
}
