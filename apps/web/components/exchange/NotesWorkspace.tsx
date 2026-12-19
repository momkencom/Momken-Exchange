'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Search, Send, StickyNote, Trash2 } from 'lucide-react';
import type { NoteView } from '@/packages/types/src/index';
import { formatUtcFullDateTime } from '@/lib/date-format';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface NotesWorkspaceProps {
  locale: Locale;
  organizationId: string;
  notes: NoteView[];
  onCreateNote: (payload: {
    organizationId: string;
    title: string;
    content: string;
    color: NoteView['color'];
  }) => Promise<void>;
  onUpdateNote: (payload: {
    organizationId: string;
    noteId: string;
    title?: string;
    content?: string;
    color?: NoteView['color'];
  }) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onSendNoteAsEmail: (note: NoteView) => void;
}

const COLOR_STYLES: Record<NoteView['color'], string> = {
  YELLOW: 'border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/30',
  BLUE: 'border-sky-200 dark:border-sky-800/70 bg-sky-50/90 dark:bg-sky-950/30',
  GREEN: 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/30',
  PINK: 'border-rose-200 dark:border-rose-800/70 bg-rose-50/90 dark:bg-rose-950/30',
};

const COLOR_OPTIONS: Array<{ color: NoteView['color']; dotClass: string }> = [
  { color: 'YELLOW', dotClass: 'bg-amber-400' },
  { color: 'BLUE', dotClass: 'bg-sky-400' },
  { color: 'GREEN', dotClass: 'bg-emerald-400' },
  { color: 'PINK', dotClass: 'bg-rose-400' },
];

export function NotesWorkspace({
  locale,
  organizationId,
  notes,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onSendNoteAsEmail,
}: NotesWorkspaceProps) {
  const t = UI_COPY[locale];
  const [searchQuery, setSearchQuery] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [color, setColor] = useState<NoteView['color']>('YELLOW');
  const [saving, setSaving] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => `${n.title} ${n.content}`.toLowerCase().includes(q));
  }, [notes, searchQuery]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    setSaving(true);
    try {
      await onCreateNote({
        organizationId,
        title: title.trim() || 'Quick Note',
        content: content.trim(),
        color,
      });
      setTitle('');
      setContent('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (noteId: string) => {
    setSaving(true);
    try {
      await onUpdateNote({
        organizationId,
        noteId,
        title: editTitle.trim(),
        content: editContent,
      });
      setEditingNoteId(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-8 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 flex flex-col gap-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#242424] dark:text-white flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <span>{t.notesTitle}</span>
            </h2>
            <p className="text-xs text-[#616161] dark:text-[#adadad]">{t.notesSubtitle}</p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#616161] dark:text-[#adadad] absolute top-2.5 start-2.5 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.notesSearchPlaceholder}
              aria-label={t.notesSearchPlaceholder}
              className="w-full min-h-[36px] ps-8 pe-3 py-1 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-xs"
            />
          </div>
        </div>

        {filteredNotes.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-[#d1d1d1] dark:border-[#333333] rounded-lg text-xs text-[#616161] dark:text-[#adadad]">
            {t.noteEmptyState}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredNotes.map((note) => {
              const isEditing = editingNoteId === note.id;
              return (
                <article
                  key={note.id}
                  className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 ${
                    COLOR_STYLES[note.color] ?? COLOR_STYLES.YELLOW
                  }`}
                >
                  {isEditing ? (
                    <div className="flex flex-col gap-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs font-semibold"
                      />
                      <textarea
                        rows={4}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#1f1f1f] text-xs"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-xs"
                        >
                          {t.toolbarLinkCancelBtn}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveEdit(note.id)}
                          className="px-2.5 py-1 rounded bg-[#0f6cbd] text-white text-xs font-semibold"
                        >
                          {t.noteSaveBtn}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div
                        className="cursor-pointer"
                        onClick={() => {
                          setEditingNoteId(note.id);
                          setEditTitle(note.title);
                          setEditContent(note.content);
                        }}
                      >
                        <h3
                          dir="auto"
                          className="text-sm font-semibold text-[#242424] dark:text-white"
                        >
                          {note.title}
                        </h3>
                        <p
                          dir="auto"
                          className="text-xs text-[#424242] dark:text-[#d6d6d6] mt-1.5 whitespace-pre-wrap leading-relaxed"
                        >
                          {note.content}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/10 dark:border-white/10">
                        <div className="flex items-center gap-1.5">
                          {COLOR_OPTIONS.map((opt) => (
                            <button
                              key={opt.color}
                              type="button"
                              aria-label={opt.color}
                              onClick={() =>
                                void onUpdateNote({
                                  organizationId,
                                  noteId: note.id,
                                  color: opt.color,
                                })
                              }
                              className={`w-3.5 h-3.5 rounded-full ${opt.dotClass} ${
                                note.color === opt.color ? 'ring-2 ring-offset-1 ring-[#0f6cbd]' : 'opacity-70 hover:opacity-100'
                              }`}
                            />
                          ))}
                          <span className="text-[10px] text-[#616161] dark:text-[#adadad] ms-1 tabular-nums">
                            {formatUtcFullDateTime(note.updatedAt, locale)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSendNoteAsEmail(note)}
                            className="px-2 py-1 rounded bg-white/80 dark:bg-[#1f1f1f] border border-[#d1d1d1] dark:border-[#3d3d3d] text-[11px] font-medium text-[#0f6cbd] dark:text-[#62abf5] inline-flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" />
                            <span>{t.noteSendViaEmailBtn}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.deleteAction} ${note.title}`}
                            onClick={() => void onDeleteNote(note.id)}
                            className="p-1 rounded text-[#616161] hover:text-[#c50f1f]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="lg:col-span-4 border border-[#e0e0e0] dark:border-[#2e2e2e] rounded-xl lg:rounded-lg bg-white dark:bg-[#1f1f1f] p-4 md:p-5 h-fit shadow-2xs">
        <h3 className="text-sm font-semibold text-[#242424] dark:text-white mb-3 flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
          <span>{t.noteNewHeading}</span>
        </h3>
        <form onSubmit={handleCreate} className="flex flex-col gap-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t.noteTitlePlaceholder}
            className="min-h-[40px] px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
          />
          <textarea
            rows={5}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={t.noteContentPlaceholder}
            className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#141414] text-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.color}
                  type="button"
                  aria-label={opt.color}
                  onClick={() => setColor(opt.color)}
                  className={`w-5 h-5 rounded-full ${opt.dotClass} ${
                    color === opt.color ? 'ring-2 ring-offset-2 ring-[#0f6cbd]' : ''
                  }`}
                />
              ))}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] dark:bg-[#479ef5] dark:text-[#0b141f] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.addNoteBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
