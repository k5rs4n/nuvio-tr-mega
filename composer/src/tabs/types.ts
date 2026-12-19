import type { ComposerConfig, PluginManifest } from '../lib/types';

export interface TabProps {
  config: ComposerConfig;
  update: (updater: (prev: ComposerConfig) => ComposerConfig) => void;
  baseManifest: PluginManifest | null;
  payloads: Record<string, string>;
  setPayloads: (updater: (prev: Record<string, string>) => Record<string, string>) => void;
  replaceDraft: (config: ComposerConfig, payloads: Record<string, string>) => void;
  pat: string;
  setPat: (v: string) => void;
}
