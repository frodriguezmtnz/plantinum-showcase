import { describe, expect, it } from 'vitest';
import {
  moderationStatusForVerdict,
  parseFakeVerdict,
  parseTriageContent,
  parseTriageResponse,
  readFinishReason,
  reviewFallback,
  reviewReasonForSettledVerdict,
  type TriageVerdict,
} from '@/lib/ai-verdict';

const meta = { provider: 'nan', model: 'NaN' };

function verdict(label: TriageVerdict['label']): TriageVerdict {
  return { label, category: null, confidence: 0.9, summary: null, ...meta };
}

describe('parseTriageContent', () => {
  it('parses a plain JSON reply', () => {
    const result = parseTriageContent(
      '{"label":"SAFE","category":"screenshot","confidence":0.93,"summary":"A trophy pop-up."}',
      'NaN',
    );
    expect(result).toMatchObject({
      label: 'SAFE',
      category: 'screenshot',
      confidence: 0.93,
      summary: 'A trophy pop-up.',
      model: 'NaN',
    });
  });

  it('strips markdown fences around the JSON', () => {
    const result = parseTriageContent(
      '```json\n{"label":"review","confidence":0.5}\n```',
      'NaN',
    );
    expect(result?.label).toBe('REVIEW');
    expect(result?.confidence).toBe(0.5);
  });

  it('accepts labelled verdicts from the model', () => {
    const result = parseTriageContent(
      '{"label":"nsfw","category":"sexual","confidence":0.99,"summary":"Explicit."}',
      'NaN',
    );
    expect(result?.label).toBe('UNSAFE');
    expect(result?.category).toBe('sexual');
  });

  it('scales a 0-100 confidence to 0-1', () => {
    const result = parseTriageContent('{"label":"SAFE","confidence":87}', 'NaN');
    expect(result?.confidence).toBeCloseTo(0.87);
  });

  it('rejects an unknown label or invalid JSON', () => {
    expect(parseTriageContent('{"label":"MAYBE"}', 'NaN')).toBeNull();
    expect(parseTriageContent('not json at all', 'NaN')).toBeNull();
  });
});

describe('parseTriageResponse', () => {
  it('reads the chat completion message content', () => {
    const result = parseTriageResponse(
      {
        choices: [
          { message: { content: '{"label":"REVIEW","summary":"Too blurry."}' } },
        ],
      },
      'NaN',
    );
    expect(result?.label).toBe('REVIEW');
    expect(result?.summary).toBe('Too blurry.');
  });

  it('returns null when the payload has no usable content', () => {
    expect(parseTriageResponse({ choices: [] }, 'NaN')).toBeNull();
    expect(parseTriageResponse({}, 'NaN')).toBeNull();
    expect(parseTriageResponse(null, 'NaN')).toBeNull();
  });
});

describe('moderationStatusForVerdict', () => {
  it('keeps safe plates published', () => {
    expect(moderationStatusForVerdict(verdict('SAFE'))).toBe('PUBLISHED');
  });

  it('sends review/unsafe verdicts to the moderator queue', () => {
    expect(moderationStatusForVerdict(verdict('REVIEW'))).toBe('UNDER_REVIEW');
    expect(moderationStatusForVerdict(verdict('UNSAFE'))).toBe('UNDER_REVIEW');
  });

  it('only auto-hides unsafe plates when the operator opts in', () => {
    expect(moderationStatusForVerdict(verdict('UNSAFE'), true)).toBe('HIDDEN');
    expect(moderationStatusForVerdict(verdict('REVIEW'), true)).toBe('UNDER_REVIEW');
  });

  it('only auto-publishes review verdicts when the operator opts in', () => {
    expect(moderationStatusForVerdict(verdict('REVIEW'), false, true)).toBe('PUBLISHED');
    expect(moderationStatusForVerdict(verdict('UNSAFE'), false, true)).toBe('UNDER_REVIEW');
  });
});

describe('reviewReasonForSettledVerdict', () => {
  it('splits unsafe verdicts from the rest of the human queue', () => {
    expect(reviewReasonForSettledVerdict(verdict('UNSAFE'))).toBe('AI_UNSAFE');
    expect(reviewReasonForSettledVerdict(verdict('REVIEW'))).toBe('AI_REVIEW');
  });

  it('treats a safe verdict stuck under review as a human decision', () => {
    expect(reviewReasonForSettledVerdict(verdict('SAFE'))).toBe('AI_REVIEW');
  });
});

describe('readFinishReason', () => {
  it('reads the finish reason from an OpenAI-compatible payload', () => {
    expect(readFinishReason({ choices: [{ finish_reason: 'content_filter' }] })).toBe('content_filter');
    expect(readFinishReason({ choices: [{ finish_reason: 'stop' }] })).toBe('stop');
  });

  it('returns null when there is no usable choice', () => {
    expect(readFinishReason(null)).toBeNull();
    expect(readFinishReason({})).toBeNull();
    expect(readFinishReason({ choices: [] })).toBeNull();
    expect(readFinishReason({ choices: [{ finish_reason: 42 }] })).toBeNull();
  });
});

describe('reviewFallback', () => {
  it('builds a fail-closed REVIEW verdict', () => {
    expect(reviewFallback('refused', 'mimo')).toMatchObject({
      label: 'REVIEW',
      category: 'other',
      summary: 'refused',
      provider: 'nan',
      model: 'mimo',
    });
  });
});

describe('parseFakeVerdict', () => {
  it('builds a deterministic verdict for local testing', () => {
    expect(parseFakeVerdict('review')).toMatchObject({
      label: 'REVIEW',
      provider: 'fake',
      model: 'fake',
    });
    expect(parseFakeVerdict('UNSAFE')?.label).toBe('UNSAFE');
  });

  it('returns null when the value is missing or unknown', () => {
    expect(parseFakeVerdict(undefined)).toBeNull();
    expect(parseFakeVerdict('')).toBeNull();
    expect(parseFakeVerdict('MAYBE')).toBeNull();
  });
});
