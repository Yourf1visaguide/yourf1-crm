import BranchSheetProviders from "@/features/branches/providers/branch-sheet-providers";

export default function BranchesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      {children}
      <BranchSheetProviders />
    </div>
  );
}
