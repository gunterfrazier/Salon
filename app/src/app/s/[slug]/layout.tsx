import SalonCredit from "./SalonCredit";

export default function PublicSalonLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="public-salon">
      {children}
      <SalonCredit />
    </div>
  );
}
