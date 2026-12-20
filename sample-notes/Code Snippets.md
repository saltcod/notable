# Code Snippets

Little things I keep reaching for.

## Git

```bash
# Undo the last commit but keep the changes
git reset --soft HEAD~1

# Tidy up merged branches
git branch --merged | grep -v main | xargs git branch -d
```

## SQL

```sql
select date_trunc('week', created_at) as week, count(*)
from signups
group by 1
order by 1 desc;
```

## TypeScript

```ts
export function debounce<T extends (...args: any[]) => void>(fn: T, ms: number) {
  let id: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), ms);
  };
}
```
