
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Shop = require("../models/Shop");

const uploadImage = require("../utils/cloudinaryUpload");
const cloudinary = require("../config/cloudinary");

// GET - Owner's products from their matching shops
const getOwnerProducts = async (req, res) => {
  try {
    const ownerShops = await Shop.find({
      mobileNumber: req.user.phoneNumber,
    }).select("_id");

    const shopIds = ownerShops.map((shop) => shop._id);

    const products = await Product.find({
      shop: { $in: shopIds },
    })
      .populate("shop", "shopName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: products.length,
      products,
    });
  } catch (error) {
    console.error("Fetch owner products error:", error.message);

    return res.status(500).json({
      success: false,
      message: "பொருட்களைப் பெற முடியவில்லை.",
    });
  }
};

// POST - Create a new product with optional image
const createProduct = async (req, res) => {
  let uploadedImage = null;

  try {
    const { productName, category, price, stock, shopId } = req.body;

    if (
      !productName?.trim() ||
      !category?.trim() ||
      price === undefined ||
      !shopId
    ) {
      return res.status(400).json({
        success: false,
        message: "அனைத்து கட்டாய விவரங்களையும் உள்ளிடவும்.",
      });
    }

    if (
      !Number.isFinite(Number(price)) ||
      Number(price) < 0 ||
      (stock !== undefined &&
        (!Number.isFinite(Number(stock)) || Number(stock) < 0))
    ) {
      return res.status(400).json({
        success: false,
        message: "விலை மற்றும் இருப்பு சரியாக இருக்க வேண்டும்.",
      });
    }

    if (!mongoose.isValidObjectId(shopId)) {
      return res.status(400).json({
        success: false,
        message: "தேர்ந்தெடுத்த கடை சரியானதல்ல.",
      });
    }

    const shop = await Shop.findOne({
      _id: shopId,
      mobileNumber: req.user.phoneNumber,
    });

    if (!shop) {
      return res.status(403).json({
        success: false,
        message: "இந்தக் கடையில் பொருள் சேர்க்க அனுமதி இல்லை.",
      });
    }

    const normalizedProductName = productName.trim();

    const existingProduct = await Product.findOne({
      shop: shop._id,
      productName: {
        $regex: `^${normalizedProductName.replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        )}$`,
        $options: "i",
      },
    });

    if (existingProduct) {
      return res.status(409).json({
        success: false,
        message: "இந்தக் கடையில் இந்தப் பொருள் ஏற்கெனவே உள்ளது.",
      });
    }

    // Upload image to Cloudinary if selected
    if (req.file) {
      uploadedImage = await uploadImage(req.file.buffer);
    }

    const product = await Product.create({
      productName: normalizedProductName,
      category: category.trim(),
      price: Number(price),
      stock: stock === undefined ? 0 : Number(stock),
      shop: shop._id,
      imageUrl: uploadedImage?.url || "",
      imagePublicId: uploadedImage?.publicId || "",
    });

    return res.status(201).json({
      success: true,
      message: "பொருள் வெற்றிகரமாகச் சேர்க்கப்பட்டது.",
      product,
    });
  } catch (error) {
    console.error("Create product error:", error.message);

    // Remove uploaded image if product creation failed
    if (uploadedImage?.publicId) {
      try {
        await cloudinary.uploader.destroy(uploadedImage.publicId);
      } catch (cleanupError) {
        console.error("Cloudinary cleanup error:", cleanupError.message);
      }
    }

    return res.status(500).json({
      success: false,
      message: "பொருளைச் சேர்க்க முடியவில்லை.",
    });
  }
};

// PUT - Update product with optional image replacement
const updateProduct = async (req, res) => {
  let uploadedImage = null;

  try {
    const { id } = req.params;
    const { productName, category, price, stock } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "பொருளின் ID சரியானதல்ல.",
      });
    }

    if (
      !productName?.trim() ||
      !category?.trim() ||
      price === undefined ||
      !Number.isFinite(Number(price)) ||
      Number(price) < 0 ||
      (stock !== undefined &&
        (!Number.isFinite(Number(stock)) || Number(stock) < 0))
    ) {
      return res.status(400).json({
        success: false,
        message: "சரியான பொருள் விவரங்களை உள்ளிடவும்.",
      });
    }

    const ownerShops = await Shop.find({
      mobileNumber: req.user.phoneNumber,
    }).select("_id");

    const shopIds = ownerShops.map((shop) => shop._id);

    const product = await Product.findOne({
      _id: id,
      shop: { $in: shopIds },
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "பொருள் கிடைக்கவில்லை.",
      });
    }

    // Keep old image details until new image is saved successfully
    const oldImagePublicId = product.imagePublicId;

    // Upload replacement image if selected
    if (req.file) {
      uploadedImage = await uploadImage(req.file.buffer);

      product.imageUrl = uploadedImage.url;
      product.imagePublicId = uploadedImage.publicId;
    }

    product.productName = productName.trim();
    product.category = category.trim();
    product.price = Number(price);

    if (stock !== undefined) {
      product.stock = Number(stock);
    }

    await product.save();

    // Delete old Cloudinary image only after successful DB update
    if (
      uploadedImage?.publicId &&
      oldImagePublicId &&
      oldImagePublicId !== uploadedImage.publicId
    ) {
      try {
        await cloudinary.uploader.destroy(oldImagePublicId);
      } catch (cleanupError) {
        console.error(
          "Old product image cleanup error:",
          cleanupError.message
        );
      }
    }

    return res.status(200).json({
      success: true,
      message: "பொருள் வெற்றிகரமாகத் திருத்தப்பட்டது.",
      product,
    });
  } catch (error) {
    console.error("Update product error:", error.message);

    // Remove new upload if product update failed
    if (uploadedImage?.publicId) {
      try {
        await cloudinary.uploader.destroy(uploadedImage.publicId);
      } catch (cleanupError) {
        console.error("Cloudinary cleanup error:", cleanupError.message);
      }
    }

    return res.status(500).json({
      success: false,
      message: "பொருளைத் திருத்த முடியவில்லை.",
    });
  }
};

// GET - Products belonging to a selected shop
const getShopProducts = async (req, res) => {
  try {
    const { shopId } = req.params;

    if (!mongoose.isValidObjectId(shopId)) {
      return res.status(400).json({
        success: false,
        message: "கடையின் ID சரியானதல்ல.",
      });
    }

    const shop = await Shop.findById(shopId).select(
      "shopName category area pincode"
    );

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: "கடை கிடைக்கவில்லை.",
      });
    }

    const products = await Product.find({
      shop: shopId,
      stock: { $gt: 0 },
    })
      .select(
        "productName category price stock shop imageUrl"
      )
      .sort({ productName: 1 });

    return res.status(200).json({
      success: true,
      shop,
      count: products.length,
      products,
    });
  } catch (error) {
    console.error("Fetch shop products error:", error.message);

    return res.status(500).json({
      success: false,
      message: "இந்தக் கடையின் பொருட்களைப் பெற முடியவில்லை.",
    });
  }
};

// DELETE - Delete an owner's product and its Cloudinary image
const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "பொருளின் ID சரியானதல்ல.",
      });
    }

    const ownerShops = await Shop.find({
      mobileNumber: req.user.phoneNumber,
    }).select("_id");

    const shopIds = ownerShops.map((shop) => shop._id);

    const product = await Product.findOne({
      _id: id,
      shop: { $in: shopIds },
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "பொருள் கிடைக்கவில்லை.",
      });
    }

    const imagePublicId = product.imagePublicId;

    await Product.deleteOne({ _id: product._id });

    // Delete image from Cloudinary after DB deletion
    if (imagePublicId) {
      try {
        await cloudinary.uploader.destroy(imagePublicId);
      } catch (cleanupError) {
        console.error(
          "Product image deletion error:",
          cleanupError.message
        );
      }
    }

    return res.status(200).json({
      success: true,
      message: "பொருள் வெற்றிகரமாக நீக்கப்பட்டது.",
    });
  } catch (error) {
    console.error("Delete product error:", error.message);

    return res.status(500).json({
      success: false,
      message: "பொருளை நீக்க முடியவில்லை.",
    });
  }
};

module.exports = {
  getOwnerProducts,
  getShopProducts,
  createProduct,
  updateProduct,
  deleteProduct,
};


