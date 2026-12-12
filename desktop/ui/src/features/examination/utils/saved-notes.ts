import { emitClinicSyncEvent, normalizeSearchText } from '@/shared/utils/search.utils';

export interface SavedClinicNoteItem {
  id?: string;
  text: string;
  usageCount?: number;
}

export function normalizeClinicNoteText(text?: string | null): string {
  return String(text || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export async function fetchSavedClinicNotes(): Promise<SavedClinicNoteItem[]> {
  const res = await fetch('/api/drugs/notes?limit=500', { cache: 'no-store' });
  if (!res.ok) return [];
  const data = await res.json();
  const list = Array.isArray(data?.payload)
    ? data.payload
    : Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data)
    ? data
    : [];
  return list
    .filter((n: any) => n && typeof n.text === 'string' && n.text.trim().length > 0)
    .map((n: any) => ({
      id: n.id || n._id,
      text: n.text,
      usageCount: n.usageCount || 0,
    }));
}

/**
 * Saves a single patient instruction permanently if it is not already tracked.
 */
export async function saveClinicNoteIfUntracked(
  rawText: string,
  knownNotes?: SavedClinicNoteItem[]
): Promise<SavedClinicNoteItem | null> {
  const cleanText = normalizeClinicNoteText(rawText);
  if (cleanText.length < 2) return null;

  const normIncoming = normalizeSearchText(cleanText);
  if (
    knownNotes &&
    knownNotes.some((n) => normalizeSearchText(n.text) === normIncoming)
  ) {
    return null;
  }

  try {
    const res = await fetch('/api/drugs/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const saved = data?.payload || data;
    if (!saved?.text) return null;

    emitClinicSyncEvent('notes');
    return {
      id: saved.id || saved._id,
      text: saved.text,
      usageCount: saved.usageCount || 1,
    };
  } catch {
    return null;
  }
}

/**
 * Splits multiline treatmentNotes and persists any newly written lines so they appear in future autocomplete.
 */
export async function syncUntrackedClinicNotes(
  rawTreatmentNotes?: string,
  knownNotes?: SavedClinicNoteItem[]
): Promise<SavedClinicNoteItem[]> {
  if (!rawTreatmentNotes) return [];

  const lines = Array.from(
    new Set(
      rawTreatmentNotes
        .split(/\r?\n/)
        .map((line) => normalizeClinicNoteText(line))
        .filter((line) => line.length >= 2)
    )
  );
  if (lines.length === 0) return [];

  const referenceList = knownNotes ?? (await fetchSavedClinicNotes().catch(() => []));
  const newlySaved: SavedClinicNoteItem[] = [];

  for (const line of lines) {
    const combinedKnown = [...referenceList, ...newlySaved];
    const saved = await saveClinicNoteIfUntracked(line, combinedKnown);
    if (saved) {
      newlySaved.push(saved);
    }
  }

  return newlySaved;
}
