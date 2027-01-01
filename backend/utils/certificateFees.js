const CertificateFees = require('../models/CertificateFees');

const FEE_KEYS = ['degreePhysical', 'degreeOnline', 'diplomaPhysical', 'diplomaOnline'];
const MAX_FEE = 100000;

// What the degree e-certificate has always cost
const DEFAULT_DEGREE_ONLINE_FEE = 1500;

// Used until the admin saves fees for the first time
const defaultFees = () => {
  const physical = Number(process.env.PHYSICAL_CERTIFICATE_FEE);
  const physicalFee = physical > 0 ? physical : 0;
  return {
    degreePhysical: physicalFee,
    degreeOnline: DEFAULT_DEGREE_ONLINE_FEE,
    diplomaPhysical: physicalFee,
    diplomaOnline: 0
  };
};

// Online: 0 means downloads are free. Physical: 0 means applications are closed.
const getFees = async () => {
  const saved = await CertificateFees.findById('current').lean();
  const source = saved || defaultFees();
  return Object.fromEntries(FEE_KEYS.map((key) => [key, source[key]]));
};

const isValidFee = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_FEE;

const saveFees = async (fees, userId) => {
  await CertificateFees.findByIdAndUpdate(
    'current',
    { ...Object.fromEntries(FEE_KEYS.map((key) => [key, fees[key]])), updatedBy: userId },
    { upsert: true, runValidators: true }
  );
  return getFees();
};

module.exports = { FEE_KEYS, MAX_FEE, DEFAULT_DEGREE_ONLINE_FEE, getFees, isValidFee, saveFees };
