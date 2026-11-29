/**
 * The one door to the icon set: Hugeicons Free (core-free-icons +
 * @hugeicons/react). Screens import icons from here, never from the package,
 * so a swap or a rename happens in this file only.
 */
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  Add01Icon,
  Alert02Icon,
  ArrowDown01Icon,
  ArrowDown02Icon,
  ArrowLeft01Icon,
  ArrowLeft02Icon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  ArrowUp01Icon,
  ArrowUp02Icon,
  ArrowUpRight01Icon,
  Building03Icon,
  Calendar03Icon,
  CalendarAdd01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Coins01Icon,
  Copy01Icon,
  CreditCardIcon,
  DashboardSquare01Icon,
  Delete02Icon,
  InformationCircleIcon,
  Invoice01Icon,
  Link01Icon,
  Location01Icon,
  Logout01Icon,
  Mail01Icon,
  MoneyReceive01Icon,
  Refresh01Icon,
  ViewIcon,
  ViewOffIcon,
  Menu01Icon,
  Moon02Icon,
  PencilEdit01Icon,
  QrCodeIcon,
  Settings01Icon,
  Sun03Icon,
  Tag01Icon,
  Tick02Icon,
  UserGroupIcon,
  UserIcon as HugeUserIcon,
  UserMultipleIcon,
  WhatsappIcon as HugeWhatsappIcon,
} from '@hugeicons/core-free-icons';
import type { JSX, SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'color' | 'ref'> & {
  size?: number | string;
  strokeWidth?: number;
};

export type Icon = (props: IconProps) => JSX.Element;

function wrap(data: IconSvgElement): Icon {
  function LobIcon({ size = 20, strokeWidth = 1.75, ...rest }: IconProps) {
    return (
      <HugeiconsIcon
        icon={data}
        size={size}
        color="currentColor"
        strokeWidth={strokeWidth}
        aria-hidden="true"
        focusable="false"
        {...rest}
      />
    );
  }
  return LobIcon;
}

export const AddIcon = wrap(Add01Icon);
export const AlertIcon = wrap(Alert02Icon);
export const ArrowDownIcon = wrap(ArrowDown02Icon);
export const ArrowLeftIcon = wrap(ArrowLeft02Icon);
export const ArrowRightIcon = wrap(ArrowRight02Icon);
export const ArrowUpIcon = wrap(ArrowUp02Icon);
export const ArrowUpRightIcon = wrap(ArrowUpRight01Icon);
export const BuildingIcon = wrap(Building03Icon);
export const CalendarIcon = wrap(Calendar03Icon);
export const CalendarAddIcon = wrap(CalendarAdd01Icon);
export const CheckCircleIcon = wrap(CheckmarkCircle02Icon);
export const CheckIcon = wrap(Tick02Icon);
export const ChevronDownIcon = wrap(ArrowDown01Icon);
export const ChevronLeftIcon = wrap(ArrowLeft01Icon);
export const ChevronRightIcon = wrap(ArrowRight01Icon);
export const ChevronUpIcon = wrap(ArrowUp01Icon);
export const ClockIcon = wrap(Clock01Icon);
export const CoinsIcon = wrap(Coins01Icon);
export const CopyIcon = wrap(Copy01Icon);
export const CardIcon = wrap(CreditCardIcon);
export const DashboardIcon = wrap(DashboardSquare01Icon);
export const DeleteIcon = wrap(Delete02Icon);
export const EditIcon = wrap(PencilEdit01Icon);
export const InfoIcon = wrap(InformationCircleIcon);
export const InvoiceIcon = wrap(Invoice01Icon);
export const LinkIcon = wrap(Link01Icon);
export const LocationIcon = wrap(Location01Icon);
export const LogoutIcon = wrap(Logout01Icon);
export const MailIcon = wrap(Mail01Icon);
export const MenuIcon = wrap(Menu01Icon);
export const RefundIcon = wrap(MoneyReceive01Icon);
export const RefreshIcon = wrap(Refresh01Icon);
export const EyeIcon = wrap(ViewIcon);
export const EyeOffIcon = wrap(ViewOffIcon);
export const MoonIcon = wrap(Moon02Icon);
export const QrIcon = wrap(QrCodeIcon);
export const SettingsIcon = wrap(Settings01Icon);
export const SunIcon = wrap(Sun03Icon);
export const TagIcon = wrap(Tag01Icon);
export const UserIcon = wrap(HugeUserIcon);
export const UsersIcon = wrap(UserMultipleIcon);
export const GroupIcon = wrap(UserGroupIcon);
export const WhatsappIcon = wrap(HugeWhatsappIcon);
export const XIcon = wrap(Cancel01Icon);

/** Lob's mark: a ball arcing over the net. Flat, one colour, currentColor. */
export function LobMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M3 20.5h18" />
      <path d="M12 20.5V14" />
      <path d="M4.5 16.5C7 10 11 6.8 15.6 6.9" strokeDasharray="0.01 3.1" />
      <circle cx="18.6" cy="7.4" r="2.6" fill="currentColor" stroke="none" />
    </svg>
  );
}
