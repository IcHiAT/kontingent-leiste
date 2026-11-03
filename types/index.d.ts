export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

declare module 'claude-code' {
  interface PluginState {
    'kontingent-leiste': {
      cachedAt: number | null
      now: number
      limits: Limit[]
    }
  }
}
