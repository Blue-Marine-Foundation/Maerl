import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import EmailImportQueue from '@/components/email-import/email-import-queue';
import {
  acceptSuggestions,
  dismissSuggestions,
  fetchPendingSuggestions,
} from '@/components/email-import/server-actions';
import type { PendingSuggestion } from '@/components/email-import/types';

vi.mock('@/components/email-import/server-actions', () => ({
  fetchPendingSuggestions: vi.fn(),
  fetchProjectOptions: vi.fn(async () => []),
  fetchIndicatorOptions: vi.fn(async () => []),
  acceptSuggestions: vi.fn(async (ids: number[]) => ids.length),
  dismissSuggestions: vi.fn(async () => undefined),
  updateSuggestion: vi.fn(async () => undefined),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function suggestion(id: number, over: Partial<PendingSuggestion> = {}): PendingSuggestion {
  return {
    id,
    kind: 'Result',
    description: `Figure number ${id}`,
    value: id * 10,
    qualifier: null,
    unit: 'ha',
    period: null,
    date: '2026-12-01',
    source_sentence: `Sentence ${id} from an email.`,
    source_author: 'A. Person',
    source_date: '2026-12-02',
    source_subject: null,
    source_link: 'https://example.org/evidence',
    project_id: 1,
    output_measurable_id: 7,
    outcome_measurable_id: null,
    project: { id: 1, name: 'Example project' },
    indicator: { code: '1.1', description: 'Area restored', unit: 'ha' },
    classification: { bucket: 'ready', reasons: [] },
    ...over,
  };
}

function renderQueue(rows: PendingSuggestion[]) {
  vi.mocked(fetchPendingSuggestions).mockResolvedValue(rows);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <EmailImportQueue />
    </QueryClientProvider>,
  );
}

test('approving ticked ready rows sends exactly those ids', async () => {
  renderQueue([suggestion(1), suggestion(2), suggestion(3)]);
  await screen.findByText('Figure number 1');

  const approve = screen.getByRole('button', { name: 'Approve selected' });
  expect((approve as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Figure number 1' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Figure number 3' }));
  fireEvent.click(approve);

  await waitFor(() => expect(acceptSuggestions).toHaveBeenCalledTimes(1));
  expect(vi.mocked(acceptSuggestions).mock.calls[0][0].sort()).toEqual([1, 3]);
});

test('select all ticks every ready row', async () => {
  renderQueue([suggestion(1), suggestion(2)]);
  await screen.findByText('Figure number 1');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
  fireEvent.click(screen.getByRole('button', { name: 'Approve selected' }));
  await waitFor(() => expect(acceptSuggestions).toHaveBeenCalled());
  expect(vi.mocked(acceptSuggestions).mock.calls[0][0].sort()).toEqual([1, 2]);
});

test('rows are grouped, with the reasons shown on rows that need a look', async () => {
  renderQueue([
    suggestion(1),
    suggestion(2, { classification: { bucket: 'check', reasons: ['The figure is not exact (about).'] } }),
    suggestion(3, { output_measurable_id: null, indicator: null, classification: { bucket: 'unmatched', reasons: ['No indicator chosen yet.'] } }),
  ]);
  await screen.findByText('Figure number 1');
  const look = screen.getByText('Needs a look').closest('details')!;
  expect(within(look).getByText('Figure number 2')).toBeTruthy();
  expect(within(look).getByText('The figure is not exact (about).')).toBeTruthy();
  expect(screen.getByText('Unmatched').closest('details')!.open).toBe(false);
  expect(screen.getByText('Ready').closest('details')!.open).toBe(true);
});

test('a row shows where its figure came from', async () => {
  renderQueue([suggestion(1)]);
  await screen.findByText('Figure number 1');
  expect(screen.getByText('Sentence 1 from an email.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Evidence link' }).getAttribute('href')).toBe('https://example.org/evidence');
  expect(screen.getByText(/Example project/)).toBeTruthy();
});

test('dismissing a row sends its id', async () => {
  renderQueue([suggestion(1), suggestion(2)]);
  await screen.findByText('Figure number 2');
  const row = screen.getByText('Figure number 2').closest('li')!;
  fireEvent.click(within(row).getByRole('button', { name: 'Dismiss' }));
  await waitFor(() => expect(dismissSuggestions).toHaveBeenCalledWith([2]));
});

test('shows a plain message when nothing is waiting', async () => {
  renderQueue([]);
  expect(await screen.findByText(/Nothing is waiting for review/)).toBeTruthy();
});
