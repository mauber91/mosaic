declare const vega: any, vegaLite: any;
interface Controls {
  size: HTMLSelectElement;
  status: HTMLButtonElement;
  ask: HTMLFormElement;
  promptBox: HTMLTextAreaElement;
  speak: HTMLButtonElement;
  send: HTMLButtonElement;
  voiceSubmit: HTMLInputElement;
  runs: HTMLDetailsElement;
  protocol: HTMLSelectElement;
  runList: HTMLSelectElement;
  clearRuns: HTMLButtonElement;
  catalogButton: HTMLButtonElement;
  undo: HTMLButtonElement;
  versions: HTMLButtonElement;
  reset: HTMLButtonElement;
  code: HTMLButtonElement;
  versionsDialog: HTMLDialogElement;
  preview: HTMLDialogElement;
  catalog: HTMLDialogElement;
  settings: HTMLDialogElement;
  models: HTMLSelectElement;
  refresh: HTMLButtonElement;
  edit: HTMLDialogElement;
  spec: HTMLDialogElement;
}
interface Dashboard {
  title: string;
  widgets: Widget[];
}
interface Widget {
  type: string;
  title: string;
  width: number;
  by?: string;
  source?: string;
  style?: Record<string, string>;
  options?: Record<string, string>;
  labels?: string[];
  values?: number[];
  rows?: (number | string)[][];
  value?: number | string;
  note?: string;
  query?: Record<string, any>;
  result?: Record<string, any>;
  composition?: LayoutPlan;
  component?: ComponentPlan;
}
interface LayoutPlan {
  sections: string[];
  fields: string[];
  columns: number;
}
interface ComponentPlan extends LayoutPlan {
  controls: string[];
  layout: string;
}
interface Attempt {
  mode: string;
  model?: string;
  raw?: string;
  native?: boolean;
  prefill?: boolean;
  unified?: boolean;
  finalTurn?: boolean;
  retryPrompt?: string;
  layoutPrompt?: string;
  finish?: string;
  calls?: any[];
  buffered?: boolean;
  first?: number;
  text?: number;
  elapsed?: number;
  result?: unknown;
  usage?: Record<string, number>;
  parsed?: any;
  resolved?: unknown;
  issue?: string;
}
interface DashboardRun {
  id: string;
  date: number;
  model: string;
  prompt: string;
  native: boolean;
  hybrid: boolean;
  mobius?: boolean;
  legacy: boolean;
  system: string;
  attempts: Attempt[];
  steps: { name: string; time: number; attempt: number }[];
  route?: string;
  fallback?: string;
  warnings?: string[];
  frame?: string;
  status?: string;
  error?: string;
  total?: number;
}
type Warn = (message: string) => void;
type Phase = (name: string, now?: number, label?: string) => void;
