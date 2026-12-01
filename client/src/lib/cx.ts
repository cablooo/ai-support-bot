export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ');

/** Shared look for text inputs and selects on the dark theme. */
export const fieldClass =
  'w-full rounded-lg border border-line bg-raised px-3.5 py-2.5 text-[15px] text-bone placeholder:text-dust/60 transition focus:border-kiln focus:outline-none aria-invalid:border-danger';
