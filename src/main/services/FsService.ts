import fs from 'fs/promises';
import path from 'path';
import type { FileNode } from '../../shared/types';

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '.next',
  '.nuxt',
  '.cache',
  'dist',
  'build',
  'out',
  '__pycache__',
  '.idea',
  '.vscode',
]);

export class FsService {
  private rootPath: string;

  constructor(rootPath: string) {
    this.rootPath = rootPath;
  }

  async readFile(filePath: string): Promise<string> {
    return fs.readFile(filePath, 'utf-8');
  }

  async writeFile(filePath: string, content: string): Promise<void> {
    await fs.writeFile(filePath, content, 'utf-8');
  }

  async readDirTree(dirPath: string): Promise<FileNode> {
    return this.buildDirTree(dirPath);
  }

  async createFile(dirPath: string, name: string): Promise<string> {
    const filePath = path.join(dirPath, name);
    await fs.writeFile(filePath, '', 'utf-8');
    return filePath;
  }

  async createDir(parentPath: string, name: string): Promise<string> {
    const dirPath = path.join(parentPath, name);
    await fs.mkdir(dirPath, { recursive: true });
    return dirPath;
  }

  async rename(oldPath: string, newPath: string): Promise<void> {
    await fs.rename(oldPath, newPath);
  }

  async delete(targetPath: string): Promise<void> {
    const stat = await fs.stat(targetPath);
    if (stat.isDirectory()) {
      await fs.rm(targetPath, { recursive: true, force: true });
    } else {
      await fs.unlink(targetPath);
    }
  }

  private async buildDirTree(dirPath: string): Promise<FileNode> {
    const name = path.basename(dirPath);
    const relativePath = path.relative(this.rootPath, dirPath) || '.';

    const node: FileNode = {
      name,
      path: dirPath,
      relativePath,
      isDirectory: true,
      children: [],
    };

    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });

      // Sort: directories first, then files, alphabetical within each group
      const sorted = entries.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) {
          return a.isDirectory() ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });

      for (const entry of sorted) {
        if (SKIP_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith('.') && entry.name !== '.gitignore') continue;

        const fullPath = path.join(dirPath, entry.name);
        const childRelativePath = path.relative(this.rootPath, fullPath);

        if (entry.isDirectory()) {
          const child = await this.buildDirTree(fullPath);
          node.children!.push(child);
        } else {
          node.children!.push({
            name: entry.name,
            path: fullPath,
            relativePath: childRelativePath,
            isDirectory: false,
          });
        }
      }
    } catch {
      node.children = [];
    }

    return node;
  }
}
