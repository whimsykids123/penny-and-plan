import { q } from "@/lib/db";
import { makeGuesser, descKey } from "@/lib/guess-core";

// Build a guesser from everything this household has categorized before
export async function loadGuesser(hh, cats) {
  const [history, rules] = await Promise.all([
    q(`SELECT description, category_id, amount, date, cat_auto AS auto FROM transactions
       WHERE household_id=$1 AND category_id IS NOT NULL ORDER BY date DESC, id DESC LIMIT 3000`, [hh]),
    q(`SELECT key, category_id, hits, updated_at FROM category_rules WHERE household_id=$1`, [hh]),
  ]);
  return makeGuesser({ history, rules, categories: cats });
}

// Remember a category the user picked by hand, so the same merchant lands there next time
export async function learnCategory(hh, description, categoryId) {
  const key = descKey(description);
  if (!key || !categoryId) return;
  await q(`INSERT INTO category_rules (household_id, key, category_id) VALUES ($1,$2,$3)
           ON CONFLICT (household_id, key) DO UPDATE SET
             hits = CASE WHEN category_rules.category_id = EXCLUDED.category_id THEN category_rules.hits + 1 ELSE 1 END,
             category_id = EXCLUDED.category_id, updated_at = now()`, [hh, key, Number(categoryId)]);
}
