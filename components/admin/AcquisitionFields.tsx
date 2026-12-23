// components/admin/AcquisitionFields.tsx — two optional inputs shown when an admin creates a
// payment link: the WhatsApp ref from the customer's message ("CBC-K7Q3P"), or the admin's
// own answer to "how did they find us?". Both only label the sale; neither is required.
import { MANUAL_CHANNELS } from "@/lib/acquisition";

export type AcquisitionInput = { whatsappRef: string; acquisitionChannel: string };
export const emptyAcquisitionInput: AcquisitionInput = { whatsappRef: "", acquisitionChannel: "" };

/** Body fields to send with the create-link request (empty values left out). */
export const acquisitionBody = (v: AcquisitionInput) => ({
  ...(v.whatsappRef.trim() ? { whatsappRef: v.whatsappRef.trim() } : {}),
  ...(v.acquisitionChannel ? { acquisitionChannel: v.acquisitionChannel } : {}),
});

export default function AcquisitionFields({ value, onChange }: { value: AcquisitionInput; onChange: (v: AcquisitionInput) => void }) {
  return (
    <div className="d-flex flex-wrap gap-2 align-items-end">
      <div>
        <label className="form-label small mb-0">WhatsApp ref (optional)</label>
        <input
          className="form-control form-control-sm"
          style={{ width: 150 }}
          placeholder="CBC-K7Q3P"
          value={value.whatsappRef}
          maxLength={12}
          onChange={(e) => onChange({ ...value, whatsappRef: e.target.value.toUpperCase() })}
          title="Shown at the end of the customer's first WhatsApp message when they messaged from the website"
        />
      </div>
      <div>
        <label className="form-label small mb-0">Came from (if no ref)</label>
        <select
          className="form-select form-select-sm"
          style={{ width: "auto" }}
          value={value.acquisitionChannel}
          disabled={!!value.whatsappRef.trim()}
          onChange={(e) => onChange({ ...value, acquisitionChannel: e.target.value })}
        >
          <option value="">Use what we know</option>
          {MANUAL_CHANNELS.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
