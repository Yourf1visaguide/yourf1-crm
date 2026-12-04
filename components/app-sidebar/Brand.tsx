import Image from "next/image";
import Link from "next/link";

export default function Brand({ collapsedState }: { collapsedState: "expanded" | "collapsed" }) {
  return (
    <Link
      href="/dashboard"
      className="flex min-h-16 items-center gap-x-2 pl-3"
      aria-label="Your F1 Visa Guide dashboard"
    >
      <div className="flex size-7 shrink-0 items-center justify-center b">
        {/* Replace with your actual logo */}
        <span className="size-7 relative">
          {/* sizes = the box's real width, so Next.js serves a small image (and no console warning). */}
          <Image src="/images/crm/f1-single.png" alt="F1 Logo" fill sizes="28px" />
        </span>
      </div>

      {collapsedState === "expanded" && (
        <div className="w-[80px] h-[28.3687943px] relative">
          <Image src="/images/crm/f1-text.png" alt="F1 Logo" fill sizes="80px" className=" block dark:hidden" />
          <Image src="/images/crm/f1-text-white.png" alt="F1 Logo" fill sizes="80px" className="  hidden dark:block  " />
          
        </div>
      )}
    </Link>
  );
}
