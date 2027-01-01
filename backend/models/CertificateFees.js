const mongoose = require('mongoose');

// The fees set by the admin, in whole rupees. There is only ever one of these
// documents; read it through utils/certificateFees, which fills in the defaults.
const certificateFeesSchema = new mongoose.Schema({
  _id: { type: String, default: 'current' },
  degreePhysical: { type: Number, required: true },
  degreeOnline: { type: Number, required: true },
  diplomaPhysical: { type: Number, required: true },
  diplomaOnline: { type: Number, required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, {
  timestamps: true
});

module.exports = mongoose.model('CertificateFees', certificateFeesSchema);
