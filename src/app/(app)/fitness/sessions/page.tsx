"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  SessionLibraryEditor,
  draftsFromTemplates,
  type SessionLibraryEditorProps,
} from "@/components/fitness/session-library-editor";
import { getFitnessSessionTemplateUseCases } from "@/composition/client";
import { t } from "@/i18n";

type DraftTemplate = SessionLibraryEditorProps["templates"][number];

export default function FitnessSessionsPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<DraftTemplate[]>([]);
  const [flagUntitled, setFlagUntitled] = useState(false);
  // The séances as last read or saved: a save writes only what changed since.
  const loaded = useRef<DraftTemplate[]>([]);
  const latest = useRef<DraftTemplate[]>([]);

  useEffect(() => {
    latest.current = templates;
  }, [templates]);

  /** Marks `drafts` as saved: they are no longer new, and later saves compare with them. */
  const markSaved = useCallback((drafts: DraftTemplate[], savedIds: string[]) => {
    const saved = new Set(savedIds);
    const byId = new Map(loaded.current.map((draft) => [draft.id, draft]));
    for (const draft of drafts) {
      if (saved.has(draft.id)) byId.set(draft.id, { ...draft, isNew: false });
    }
    loaded.current = [...byId.values()];
    setTemplates((current) =>
      current.map((draft) => (saved.has(draft.id) ? { ...draft, isNew: false } : draft)),
    );
  }, []);

  const loadTemplates = useCallback(async () => {
    const uc = await getFitnessSessionTemplateUseCases();
    const drafts = draftsFromTemplates(await uc.listTemplates());
    loaded.current = drafts;
    setTemplates(drafts);
  }, []);

  /** After an undo: the séance restored comes back, edits to the others stay. */
  const reloadRestored = useCallback(async () => {
    const uc = await getFitnessSessionTemplateUseCases();
    const stored = draftsFromTemplates(await uc.listTemplates());
    const shown = new Set(latest.current.map((draft) => draft.id));
    const restored = stored.filter((draft) => !shown.has(draft.id));
    loaded.current = [
      ...loaded.current.filter((d) => !restored.some((r) => r.id === d.id)),
      ...restored,
    ];
    setTemplates((current) => [...current, ...restored].sort((a, b) => a.sortOrder - b.sortOrder));
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  // Leaving the library (another screen, the app in the background) saves the séances edited
  // here that have a title; an untitled new one is the only thing not kept.
  useEffect(() => {
    const saveOnLeave = () => {
      const drafts = latest.current;
      const base = loaded.current;
      void getFitnessSessionTemplateUseCases()
        .then((uc) => uc.saveTemplateLibrary(drafts, { loaded: base, skipUntitled: true }))
        .then((result) => {
          if (result.ok && result.savedIds.length > 0) markSaved(drafts, result.savedIds);
        })
        .catch((error: unknown) => console.error("Sport: séances not saved on leave", error));
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveOnLeave();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      saveOnLeave();
    };
  }, [markSaved]);

  const save = async () => {
    const uc = await getFitnessSessionTemplateUseCases();
    const result = await uc.saveTemplateLibrary(templates, { loaded: loaded.current });
    if (!result.ok) {
      setFlagUntitled(true);
      return;
    }
    markSaved(
      templates,
      templates.map((draft) => draft.id),
    );
    router.push("/fitness");
  };

  return (
    <div className="mx-auto max-w-lg p-4">
      <h1 className="mb-4">{t("fitness.sessions.title")}</h1>
      <SessionLibraryEditor
        templates={templates}
        onTemplatesChange={setTemplates}
        onSave={() => void save()}
        onReload={() => void reloadRestored()}
        flagUntitled={flagUntitled}
      />
    </div>
  );
}
