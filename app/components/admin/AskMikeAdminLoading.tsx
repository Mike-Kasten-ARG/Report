import { UiLoading } from "../UiStates";

/** Loading placeholder so Admin surfaces keep chrome while data arrives. */
export default function AskMikeAdminLoading({ label = "Loading Ask Mike Admin" }: { label?: string }) {
  return <UiLoading label={label} />;
}
