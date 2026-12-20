const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const transaction = require('../db/user-transaction');
const validId = n => Number.isInteger(n) && n > 0 && n <= 2147483647;
const validQuantity = n => Number.isInteger(n) && n >= 1 && n <= 99;
router.use((req, res, next) => req.session.user ? next() : res.status(401).json({error:'Please login to access cart'}));
function failure(res, error) {
  if (error.status) return res.status(error.status).json({error:error.message});
  if (error.code === '23503') return res.status(404).json({error:'Book not found'});
  console.error('Cart operation failed', error.code || 'unknown');
  return res.status(500).json({error:'Cart operation failed'});
}
router.get('/', async (req,res) => {
  try {
    const result = await pool.query(`SELECT c.cart_id,c.quantity,c.created_at,b.book_id,b.title,b.author,b.price,b.image_url
      FROM cart_items c JOIN books b ON b.book_id=c.book_id WHERE c.user_id=$1 ORDER BY c.created_at DESC`, [req.session.user.id]);
    res.json({cartItems:result.rows});
  } catch (e) { failure(res,e); }
});
router.post('/', async (req,res) => {
  const {bookId,quantity=1} = req.body || {};
  if (!validId(bookId) || !validQuantity(quantity)) return res.status(400).json({error:'Invalid book ID or quantity (1-99)'});
  try {
    const result = await transaction(req.session.user.id, client => client.query(`INSERT INTO cart_items(user_id,book_id,quantity)
      VALUES($1,$2,$3) ON CONFLICT(user_id,book_id) DO UPDATE SET quantity=cart_items.quantity+EXCLUDED.quantity
      WHERE cart_items.quantity+EXCLUDED.quantity<=99 RETURNING cart_id`, [req.session.user.id,bookId,quantity]));
    if (!result.rowCount) return res.status(400).json({error:'Maximum quantity is 99'});
    res.json({message:'Cart updated',cartId:result.rows[0].cart_id});
  } catch (e) { failure(res,e); }
});
router.put('/:cartId', async (req,res) => {
  const id=Number(req.params.cartId), {quantity}=req.body || {};
  if (!validId(id) || !validQuantity(quantity)) return res.status(400).json({error:'Invalid cart ID or quantity (1-99)'});
  try {
    const result=await transaction(req.session.user.id, client=>client.query('UPDATE cart_items SET quantity=$1 WHERE cart_id=$2 AND user_id=$3',[quantity,id,req.session.user.id]));
    if (!result.rowCount) return res.status(404).json({error:'Cart item not found'});
    res.json({message:'Cart updated'});
  } catch(e) { failure(res,e); }
});
router.delete('/:cartId', async (req,res) => {
  const id=Number(req.params.cartId);
  if (!validId(id)) return res.status(400).json({error:'Invalid cart ID'});
  try {
    const result=await transaction(req.session.user.id, client=>client.query('DELETE FROM cart_items WHERE cart_id=$1 AND user_id=$2',[id,req.session.user.id]));
    if (!result.rowCount) return res.status(404).json({error:'Cart item not found'});
    res.json({message:'Item removed'});
  } catch(e) { failure(res,e); }
});
module.exports=router;
