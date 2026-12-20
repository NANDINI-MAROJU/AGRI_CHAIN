const User = require('../models/User');
const Notification = require('../models/Notification');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../middleware/auth');
const { SELF_REGISTER_ROLES, ROLE_LABELS } = require('../utils/constants');

function authPayload(user) {
  return {
    token: signToken(user),
    user: {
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
      createdAt: user.createdAt,
    },
  };
}

const register = asyncHandler(async (req, res) => {
  const { name, email, password, role, phone, address, organization, walletAddress } = req.body;

  if (!SELF_REGISTER_ROLES.includes(role)) {
    throw ApiError.badRequest(
      `You cannot register with the role "${role}". Allowed roles: ${SELF_REGISTER_ROLES.join(', ')}.`
    );
  }

  const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists', 'EMAIL_IN_USE');
  }

  const user = await User.create({
    name,
    email,
    password,
    role,
    phone: phone || '',
    address: address || '',
    organization: organization || '',
    walletAddress: walletAddress || null,
  });

  await Notification.create({
    user: user._id,
    message: `Welcome to AgriChain, ${user.name}! Complete a batch to start building its blockchain trail.`,
    type: 'success',
  });

  res.status(201).json({ success: true, message: 'Account created successfully', data: authPayload(user) });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  if (!user) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const matches = await user.comparePassword(password);
  if (!matches) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (user.status !== 'active') {
    throw ApiError.forbidden(
      `This account is ${user.status}. Please contact the administrator.`,
      'ACCOUNT_DISABLED'
    );
  }

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  res.json({ success: true, message: 'Signed in successfully', data: authPayload(user) });
});

const profile = asyncHandler(async (req, res) => {
  const unread = await Notification.countDocuments({ user: req.user._id, read: false });
  res.json({
    success: true,
    data: {
      ...authPayload(req.user),
      unreadNotifications: unread,
    },
  });
});

module.exports = { register, login, profile };
