/** Diretrizes personalizadas do usuário para a IA, persistidas em data/instructions.json. */
import path from 'path';
import { readJsonFile, writeJsonFileNow } from '../core/jsonFile';

export interface CustomInstruction {
  id: string;
  text: string;
  enabled: boolean;
  createdAt: string;
}

export class InstructionsStore {
  private items: CustomInstruction[];
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'instructions.json');
    const stored = readJsonFile<CustomInstruction[]>(this.file, []);
    this.items = Array.isArray(stored) ? stored.filter((i) => i && typeof i.id === 'string' && typeof i.text === 'string') : [];
  }

  private save(): void {
    writeJsonFileNow(this.file, this.items);
  }

  list(): CustomInstruction[] {
    return [...this.items];
  }

  add(text: string): CustomInstruction {
    const item: CustomInstruction = {
      id: `inst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: text.trim(),
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    this.items.unshift(item);
    this.save();
    return item;
  }

  toggle(id: string, enabled?: boolean): CustomInstruction | null {
    const item = this.items.find((i) => i.id === id);
    if (!item) return null;
    item.enabled = typeof enabled === 'boolean' ? enabled : !item.enabled;
    this.save();
    return item;
  }

  update(id: string, text: string): CustomInstruction | null {
    const item = this.items.find((i) => i.id === id);
    if (!item) return null;
    item.text = text.trim();
    this.save();
    return item;
  }

  remove(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.id !== id);
    if (this.items.length === before) return false;
    this.save();
    return true;
  }

  /** Bloco de texto para o prompt do sistema ('' se não houver diretrizes ativas). */
  activePrompt(): string {
    const active = this.items.filter((i) => i.enabled);
    if (active.length === 0) return '';
    const list = active.map((i, n) => `${n + 1}. ${i.text}`).join('\n');
    return `\nDIRETRIZES E REGRAS PERSONALIZADAS DO USUÁRIO:\n${list}\nVocê DEVE respeitar e priorizar essas diretrizes em suas decisões.\n`;
  }
}
