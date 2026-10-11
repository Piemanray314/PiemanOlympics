export function FlashingWarning({ children }: { children: string }) {
  return <p className="flashing-warning"><span aria-hidden="true">※</span> {children}</p>
}
