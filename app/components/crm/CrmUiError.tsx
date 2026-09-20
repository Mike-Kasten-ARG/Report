import { UiError } from "../UiStates";
import { crmUserFacingError } from "../../lib/crm/userFacing";

export default function CrmUiError({ title, error }: { title?: string; error: unknown }) {
  return <UiError title={title} error={crmUserFacingError(error)} />;
}
