/** Keeps the page header (and its tabs) above an empty list, which `List` would otherwise drop. */
export function ListWithTabs({
  header,
  keepHeader,
  children,
}: {
  header: React.ReactNode
  keepHeader: boolean
  children: React.ReactNode
}) {
  if (!keepHeader) return children
  return (
    <div className="flex flex-col gap-4 max-md:flex-1">
      {header}
      {children}
    </div>
  )
}
