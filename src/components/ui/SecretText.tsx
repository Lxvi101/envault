/** Shows a revealed value with digits and symbols colored, so that l, 1, O and 0 are easy to tell apart. */
export function SecretText({ value }: { value: string }) {
  const parts = value.match(/\d+|[A-Za-z]+|\s+|[^\dA-Za-z\s]+/g) ?? [];
  return (
    <>
      {parts.map((part, i) => {
        const color = /\d/.test(part) ? "text-label" : /[A-Za-z\s]/.test(part) ? "" : "text-danger";
        return (
          <span key={i} className={color}>
            {part}
          </span>
        );
      })}
    </>
  );
}
