
const express = require("express");
const router = express.Router();

const upload = require("../middleware/upload");

const {
  getOwnerProducts,
  getShopProducts,
  createProduct,
  updateProduct,
  deleteProduct,
} = require("../controllers/productController");

const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");


router.get(
  "/owner",
  protect,
  authorizeRoles("owner"),
  getOwnerProducts
);


router.get(
  "/shop/:shopId",
  protect,
  authorizeRoles("user"),
  getShopProducts
);


router.post(
  "/",
  protect,
  authorizeRoles("owner"),
  upload.single("image"),
  createProduct
);


router.put(
  "/:id",
  protect,
  authorizeRoles("owner"),
  upload.single("image"),
  updateProduct
);


router.delete(
  "/:id",
  protect,
  authorizeRoles("owner"),
  deleteProduct
);

module.exports = router;
