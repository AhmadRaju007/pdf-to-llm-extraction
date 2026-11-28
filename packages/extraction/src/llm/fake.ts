import { FIELD_REGISTRY } from '@lomi/core';
import { z } from 'zod';
import { FAKE_OUTPUTS, detectFakeLabel, unknownDocumentOutput } from './fake-outputs.js';
import { abortedError } from './shared.js';
import type { ExtractionRequest, ExtractionResult, LlmExtractor, ModelOutput } from './types.js';

export type FakeMode = 'ok' | 'fail_once' | 'invent_quote';

export interface FakeOptions {
  delayMs?: number;
  mode?: FakeMode;
}

const MODES: readonly string[] = ['ok', 'fail_once', 'invent_quote'];

export function fakeOptionsFromEnv(env: Record<string, string | undefined>): Required<FakeOptions> {
  const raw = env.LLM_FAKE_DELAY_MS;
  const n = raw !== undefined && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : 0;
  const m = env.LLM_FAKE_MODE?.trim();
  return { delayMs: n, mode: m !== undefined && MODES.includes(m) ? (m as FakeMode) : 'ok' };
}

/** Keys already failed once, per process. */
const failedOnce = new Set<string>();
export function resetFakeState(): void {
  failedOnce.clear();
}

function fieldNamesOf(schema: z.ZodType): string[] {
  const shape = (schema as unknown as { shape?: Record<string, unknown> }).shape;
  return shape ? Object.keys(shape) : [];
}

function wait(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = (): void => {
      clearTimeout(t);
      resolve(false);
    };
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function inventQuote(output: ModelOutput): ModelOutput {
  const money = new Set(
    Object.values(FIELD_REGISTRY)
      .flat()
      .filter((d) => d.type === 'money')
      .map((d) => d.field),
  );
  const key = 'total_amount' in output ? 'total_amount' : Object.keys(output).find((k) => money.has(k));
  if (!key) return output;
  return {
    ...output,
    [key]: { status: 'found', evidence: 'Total Due: $9,999.00', value: '9999.00', reason: '' },
  };
}

export function createFakeExtractor(opts: FakeOptions = {}): LlmExtractor {
  const delayMs = opts.delayMs ?? 0;
  const mode = opts.mode ?? 'ok';
  const model = 'fake-fixtures';
  return {
    provider: 'fake',
    model,
    async extract(req: ExtractionRequest): Promise<ExtractionResult> {
      const request = { label: req.label, schemaName: req.schemaName, system: req.system, user: req.user };
      const call = (rawResponse: unknown) => ({ provider: 'fake' as const, model, request, rawResponse, usage: null });

      if (delayMs > 0 && !(await wait(delayMs, req.signal))) {
        return { ok: false, error: abortedError(), call: call(null) };
      }
      if (req.signal.aborted) return { ok: false, error: abortedError(), call: call(null) };

      if (mode === 'fail_once') {
        const key = `${req.label}\u0000${req.text}`;
        if (!failedOnce.has(key)) {
          failedOnce.add(key);
          return {
            ok: false,
            error: { kind: 'transient', code: 'llm_transient', message: 'fake provider: simulated transient failure' },
            call: call(null),
          };
        }
      }

      const label = Object.hasOwn(FAKE_OUTPUTS, req.label) ? req.label : detectFakeLabel(req.text);
      let output: ModelOutput = label
        ? (FAKE_OUTPUTS[label] as ModelOutput)
        : unknownDocumentOutput(fieldNamesOf(req.schema));
      if (mode === 'invent_quote') output = inventQuote(output);
      return { ok: true, output, call: call(output) };
    },
  };
}
