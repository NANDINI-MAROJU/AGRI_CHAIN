const express = require('express');
const {
  adminDashboard,
  farmerDashboard,
  collectionDashboard,
  transporterDashboard,
  warehouseDashboard,
  distributorDashboard,
  retailerDashboard,
} = require('../controllers/dashboardController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/admin', authorize('admin'), adminDashboard);
router.get('/farmer', authorize('farmer', 'admin'), farmerDashboard);
router.get('/collection', authorize('collection', 'admin'), collectionDashboard);
router.get('/transporter', authorize('transporter', 'admin'), transporterDashboard);
router.get('/warehouse', authorize('warehouse', 'admin'), warehouseDashboard);
router.get('/distributor', authorize('distributor', 'admin'), distributorDashboard);
router.get('/retailer', authorize('retailer', 'admin'), retailerDashboard);

module.exports = router;
