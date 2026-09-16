import type { CrmContact } from "../../lib/crm/contacts";

function dash(value: string | null | undefined): string {
  return value ? value : "—";
}

/** Compact list-row cells for B3 hygiene fields. Coder 4 owns the Contacts table. */
export default function ContactHygieneCells({ contact }: { contact: CrmContact }) {
  return (
    <>
      <td className="px-4 py-3 text-m-text-muted">{dash(contact.contactType)}</td>
      <td className="px-4 py-3 text-m-text-muted">
        {contact.isPrimaryEmail === true ? "Primary" : contact.isPrimaryEmail === false ? "No" : "—"}
      </td>
      <td className="px-4 py-3 text-m-text-muted">{contact.dontSendMassMail ? "Don't mail" : "OK"}</td>
    </>
  );
}
