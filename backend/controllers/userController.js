const User = require('../models/User');
const Product = require('../models/Product');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginated, escapeRegex } = require('../utils/helpers');
const { ALL_ROLES, ROLE_LABELS } = require('../utils/constants');

function serializeUser(user, extra = {}) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    roleLabel: ROLE_LABELS[user.role] || user.role,
    phone: user.phone,
    address: user.address,
    organization: user.organization,
    walletAddress: user.walletAddress,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    ...extra,
  };
}

async function ensureAdminRemains(target, updates) {
  const removesAdmin =
    target.role === 'admin' &&
    target.status === 'active' &&
    ((updates.role && updates.role !== 'admin') || (updates.status && updates.status !== 'active'));
  if (!removesAdmin) return;
  const activeAdmins = await User.countDocuments({ role: 'admin', status: 'active' });
  if (activeAdmins <= 1) {
    throw ApiError.badRequest('At least one active administrator account must remain', 'LAST_ADMIN');
  }
}

const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { limit: 20 });
  const filter = {};
  if (req.query.role && ALL_ROLES.includes(req.query.role)) filter.role = req.query.role;
  if (req.query.status && ['active', 'inactive', 'suspended'].includes(req.query.status)) {
    filter.status = req.query.status;
  }
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { organization: regex }, { phone: regex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  const counts = await User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]);

  res.json({
    success: true,
    data: {
      ...paginated(users.map((user) => serializeUser(user)), total, page, limit),
      roleCounts: counts.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {}),
    },
  });
});

const getUser = asyncHandler(async (req, res) => {
  const isSelf = String(req.user._id) === String(req.params.id);
  if (!isSelf && req.user.role !== 'admin') {
    throw ApiError.forbidden('You can only view your own profile');
  }
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND');

  const productCount = await Product.countDocuments({ farmer: user._id });
  res.json({
    success: true,
    data: serializeUser(user, { produceBatches: productCount }),
  });
});

const updateUser = asyncHandler(async (req, res) => {
  const isSelf = String(req.user._id) === String(req.params.id);
  const isAdmin = req.user.role === 'admin';
  if (!isSelf && !isAdmin) throw ApiError.forbidden('You cannot update this account');

  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND');

  const allowed = ['name', 'phone', 'address', 'organization', 'walletAddress'];
  if (isAdmin) allowed.push('email', 'role', 'status');

  const updates = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }

  if (updates.role && !ALL_ROLES.includes(updates.role)) {
    throw ApiError.badRequest('Invalid role');
  }
  if (updates.status && !['active', 'inactive', 'suspended'].includes(updates.status)) {
    throw ApiError.badRequest('Invalid account status');
  }
  if (isSelf && !isAdmin) {
    delete updates.role;
    delete updates.status;
  }
  if (isSelf && updates.status && updates.status !== 'active') {
    throw ApiError.badRequest('You cannot deactivate your own account', 'SELF_DEACTIVATION');
  }
  if (isSelf && updates.role && updates.role !== user.role) {
    throw ApiError.badRequest('You cannot change your own role', 'SELF_ROLE_CHANGE');
  }
  await ensureAdminRemains(user, updates);

  if (updates.email) updates.email = String(updates.email).toLowerCase().trim();
  if (updates.walletAddress) updates.walletAddress = String(updates.walletAddress).toLowerCase().trim();

  Object.assign(user, updates);
  await user.save();

  res.json({ success: true, message: 'Profile updated', data: serializeUser(user) });
});

const updateProfile = asyncHandler(async (req, res) => {
  const updates = {};
  for (const field of ['name', 'phone', 'address', 'organization', 'walletAddress']) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }
  if (updates.walletAddress) updates.walletAddress = String(updates.walletAddress).toLowerCase().trim();

  Object.assign(req.user, updates);
  await req.user.save();
  res.json({ success: true, message: 'Profile updated', data: serializeUser(req.user) });
});

const updateStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!['active', 'inactive', 'suspended'].includes(status)) {
    throw ApiError.badRequest('Status must be active, inactive or suspended');
  }
  if (String(req.user._id) === String(req.params.id)) {
    throw ApiError.badRequest('You cannot change the status of your own account', 'SELF_STATUS');
  }

  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found', 'USER_NOT_FOUND');

  await ensureAdminRemains(user, { status });
  user.status = status;
  await user.save();

  res.json({
    success: true,
    message: `Account ${status === 'active' ? 'activated' : status}`,
    data: serializeUser(user),
  });
});

module.exports = { listUsers, getUser, updateUser, updateProfile, updateStatus };
