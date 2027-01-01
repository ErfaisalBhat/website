import { useState } from 'react';

const FIELDS = [
  { key: 'fullName', label: 'Full name', autoComplete: 'name', maxLength: 100 },
  { key: 'phone', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national', pattern: '[6-9][0-9]{9}', title: '10-digit mobile number' },
  { key: 'email', label: 'Email', type: 'email', autoComplete: 'email', maxLength: 150 },
];

// `onApply(contact)` must return the payment page URL, or throw an Error with a
// message to show the student.
const PhysicalCertificateApply = ({ open, fee, application, defaultName = '', onApply }) => {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ fullName: defaultName, phone: '', email: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const awaitingPayment = application?.status === 'awaiting_payment';
  const inProgress = application && !awaitingPayment && !['dispatched', 'collected'].includes(application.status);
  const price = awaitingPayment ? application.amount : fee;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      // Same tab, so Zoho can send the student back to this page
      window.location.href = await onApply(form);
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  };

  // Paid and not dispatched yet: there is nothing for the student to do here
  if (inProgress) return null;

  return (
    <div className="mt-3">
      {open ? (
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className="w-full rounded-md border border-green-600 bg-white px-4 py-2 text-sm text-green-700 transition-colors hover:bg-green-50"
        >
          {awaitingPayment ? 'Complete Payment for Physical Certificate' : `Apply for Physical Certificate (₹${price})`}
        </button>
      ) : (
        <p className="text-xs text-gray-500">Physical certificate applications are not open yet.</p>
      )}

      {showForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSubmit}
            role="dialog"
            aria-modal="true"
            aria-label="Apply for physical certificate"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 text-left shadow-2xl"
          >
            <h3 className="mb-4 text-lg font-bold text-gray-900">Apply for Physical Certificate</h3>

            <div className="space-y-4">
              {FIELDS.map(({ key, label, ...inputProps }) => (
                <label key={key} className="block text-sm font-medium text-gray-700">
                  {label}
                  <input
                    type="text"
                    required
                    {...inputProps}
                    value={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-gray-300 p-2.5 text-sm text-gray-900 outline-none focus:border-green-600 focus:ring-1 focus:ring-green-600"
                  />
                </label>
              ))}
            </div>

            {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                disabled={submitting}
                className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {submitting ? 'Opening payment page...' : `Pay ₹${price}`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default PhysicalCertificateApply;
