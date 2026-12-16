import { Router } from 'express';

const router = Router();

router.post('/', async (req, res) => {
  const { message } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({ success: false, message: 'Message is required.' });
  }

  const text = String(message).toLowerCase();
  let reply =
    'You can search trains on the home page, select a seat class, and pay securely via SSLCommerz.';

  if (text.includes('refund') || text.includes('cancel')) {
    reply =
      'To cancel or request a refund, please check your booking in My Bookings with your Transaction ID.';
  } else if (text.includes('pay') || text.includes('sslcommerz') || text.includes('bkash')) {
    reply =
      'We support bKash, Nagad, cards, and bank transfers through SSLCommerz.';
  } else if (text.includes('seat') || text.includes('class')) {
    reply =
      'Available classes include SNIGDHA, AC_S, AC_B, and S_CHAIR depending on the train.';
  }

  return res.json({ success: true, reply });
});

export default router;
