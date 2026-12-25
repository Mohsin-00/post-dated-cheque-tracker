import type { SVGProps } from "react";

/* Drawn on a 20 unit grid with one line weight. Used only where words alone would be slower. */

function Icon({ children, size = 20, ...rest }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}
    >
      {children}
    </svg>
  );
}

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

export const CloseIcon = (props: IconProps) => <Icon {...props}><path d="m5 5 10 10M15 5 5 15" /></Icon>;
export const SearchIcon = (props: IconProps) => <Icon {...props}><circle cx="8.8" cy="8.8" r="5.3" /><path d="m13 13 4 4" /></Icon>;
export const PlusIcon = (props: IconProps) => <Icon {...props}><path d="M10 4v12M4 10h12" /></Icon>;
export const ChevronIcon = (props: IconProps) => <Icon {...props}><path d="m5.5 8 4.5 4.5L14.5 8" /></Icon>;
export const DiaryIcon = (props: IconProps) => <Icon {...props}><path d="M4 3.5h12v13H4zM7 3.5v13M10 7.5h3.5M10 10.5h3.5" /></Icon>;
export const ChequeIcon = (props: IconProps) => <Icon {...props}><path d="M2.5 5h15v10h-15zM5 12.2h5M12.5 8h2.5" /></Icon>;
export const CoverIcon = (props: IconProps) => <Icon {...props}><path d="M3 4v12.5h14M5.5 7H9v5h3.5V9H17" /></Icon>;
export const MoreIcon = (props: IconProps) => <Icon {...props}><path d="M4 6h12M4 10h12M4 14h12" /></Icon>;
export const WhatsAppIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.2 16.8 4.3 13A7 7 0 1 1 7 15.7z" />
    <path d="M7.6 7.2c-.4 2.4 2.7 5.4 5 5l.6-1.4-1.7-.9-.8.8c-.8-.4-1.3-.9-1.6-1.6l.8-.8-.9-1.7z" fill="currentColor" stroke="none" />
  </Icon>
);
export const CameraIcon = (props: IconProps) => <Icon {...props}><path d="M2.5 6.5h3.2L7 4.5h6l1.3 2h3.2v9.5h-15z" /><circle cx="10" cy="11" r="2.8" /></Icon>;

/** The mark is the symbol printed at the foot of a cheque in front of the bank's number. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size * 0.86} height={size} viewBox="0 0 24 28" fill="currentColor" aria-hidden="true">
      <path d="M0 0h8v28H0zM13 0h11v11H13zM13 17h11v11H13z" />
    </svg>
  );
}

export const BRAND = "Postdated";

export function Brand() {
  return (
    <>
      <Logo />
      {BRAND}
    </>
  );
}
