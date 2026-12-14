import { requireUser, handle } from "@/lib/auth";
import { categories } from "@/lib/budget";
import { loadGuesser } from "@/lib/guess";
export const dynamic = "force-dynamic";

// Guess categories for one or many descriptions, from this household's past entries
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { items = [] } = await req.json();
  const guess = await loadGuesser(user.household_id, await categories(user.household_id));
  return { guesses: items.slice(0, 500).map((it) => guess(String(it.description || ""), null, Number(it.amount) || 0)) };
});
