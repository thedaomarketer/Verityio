import { SectionTabs } from "@/components/app-shell/section-tabs";

export default function MoneySectionLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <SectionTabs section="money" />
      {children}
    </div>
  );
}
