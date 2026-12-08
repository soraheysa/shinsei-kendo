import { addMember } from "../actions";

/** Owner/admin: put someone on the roster without the join form. */
export function AddMemberForm({ dojo }: { dojo: string }) {
  return (
    <section className="card h-full p-4">
      <h2 className="h-display text-xl font-semibold">Add member</h2>
      <p className="text-xs text-ink-soft">Adds someone straight to the roster, skipping the join form. They link their account on first sign-in with this email.</p>
      <form action={addMember} className="mt-3 space-y-2">
        <input type="hidden" name="dojo" value={dojo} />
        <input name="name" className="input" placeholder="Name on the ladder" required />
        <input name="email" type="email" className="input" placeholder="Email (links on first sign-in)" />
        <select name="level" className="input" defaultValue="shiaisha"><option value="shiaisha">L4 · Shiaisha (bogu)</option><option value="non_shiaisha">L5 · Non-shiaisha</option></select>
        <button className="btn btn-primary">Add</button>
      </form>
    </section>
  );
}
