import type {
  OnCookbook,
  OnRecipe,
  RecipeSourceEdit,
} from "@/application/direct-edit/recipe-edits";
import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import { t } from "@/i18n";

export type SourcePicks = {
  /** Saves at once, one write after the other. */
  pick(edit: RecipeSourceEdit): Promise<void>;
  /** The sheet closed: one toast for all of it, none when everything is as it was. */
  closed(): Promise<void>;
};

/** An ouvrage just created has no id yet: it is only told apart from the others. */
const NEW = "new";

export function sourceMessage(was: unknown, is: unknown): string {
  if (is === null) return t("recipe.edit.removed.source");
  return t(was === null ? "recipe.edit.added.source" : "recipe.edit.saved.source");
}

type See = (key: string, was: unknown, is: unknown) => void;

/** The same edit, telling what it changes. */
function watched(edit: RecipeSourceEdit, see: See): RecipeSourceEdit {
  return edit.owner.kind === "cookbook"
    ? watchCookbook(edit as OnCookbook, see)
    : watchRecipe(edit as OnRecipe, see);
}

const watchCookbook = ({ owner, change }: OnCookbook, see: See): OnCookbook => ({
  owner,
  change(current) {
    const patch = change(current);
    for (const field of ["author", "isbn"] as const)
      if (field in patch) see(`${field}:${owner.id}`, current[field], patch[field]);
    return patch;
  },
});

const watchRecipe = ({ owner, change }: OnRecipe, see: See): OnRecipe => ({
  owner,
  change(current) {
    const patch = change(current);
    const { cookbookId, sourcePage } = { ...current, ...patch };
    const taken = patch.pendingCookbookTitle === undefined ? cookbookId : NEW;
    see("cookbookId", current.cookbookId, taken);
    see("sourcePage", current.sourcePage, sourcePage);
    return patch;
  },
});

/**
 * What one opening of « Ouvrage source » changes (028 FR-015, FR-020): the recipe's ouvrage and
 * page, and what the ouvrage shares with its other recipes, all undone together.
 */
export function createSourcePicks(deps: {
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
}): SourcePicks {
  let undo: UndoPlan = [];
  /** Each value touched: before the sheet, and now. */
  const values = new Map<string, { was: unknown; is: unknown }>();
  let writes: Promise<unknown> = Promise.resolve();

  const write = async (edit: RecipeSourceEdit) => {
    const seen = new Map<string, { was: unknown; is: unknown }>();
    const applied = await deps.apply(watched(edit, (key, was, is) => seen.set(key, { was, is })));
    if (applied === null) return;
    undo = mergeUndo(undo, applied);
    for (const [key, { was, is }] of seen)
      values.set(key, { was: values.has(key) ? values.get(key)!.was : was, is });
  };

  return {
    pick(edit) {
      const done = writes.then(() => write(edit));
      writes = done.catch(() => undefined);
      return done;
    },
    async closed() {
      // A page left with words typed gives them after its sheet has said it closed.
      await Promise.resolve();
      await writes;
      const all = undo;
      const { was, is } = values.get("cookbookId") ?? { was: undefined, is: undefined };
      const changed = [...values.values()].some((value) => value.was !== value.is);
      undo = [];
      values.clear();
      if (!changed) return;
      deps.show(all, was === is ? t("recipe.edit.saved.source") : sourceMessage(was, is));
    },
  };
}
