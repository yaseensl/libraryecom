const express = require('express');
const router = express.Router();
const transaction = require('../db/user-transaction');
router.post('/create-order', async (req,res) => {
  if (!req.session.user) return res.status(401).json({error:'Please login'});
  const {shippingName,shippingAddress,shippingCity,shippingState,shippingZip,demoPayment} = req.body || {};
  const fields=[shippingName,shippingAddress,shippingCity,shippingState,shippingZip];
  if (fields.some(v=>typeof v!=='string'||!v.trim()||v.length>200) || demoPayment!==true)
    return res.status(400).json({error:'Valid shipping details and demo payment required'});
  try {
    const result = await transaction(req.session.user.id, async client => {
      const cart=await client.query(`SELECT c.book_id,c.quantity,b.price FROM cart_items c
        JOIN books b ON b.book_id=c.book_id WHERE c.user_id=$1`,[req.session.user.id]);
      if (!cart.rowCount) { const e=new Error('Cart is empty'); e.status=400; throw e; }
      const subtotal=cart.rows.reduce((sum,item)=>sum+Math.round(Number(item.price)*100)*item.quantity,0);
      const tax=Math.round(subtotal/10), total=subtotal+tax;
      const dollars=cents=>(cents/100).toFixed(2);
      const order=await client.query(`INSERT INTO orders(user_id,total_amount,subtotal,tax,shipping_name,shipping_address,
        shipping_city,shipping_state,shipping_zip,card_last_four,order_status)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'0000','confirmed') RETURNING order_id`,
        [req.session.user.id,dollars(total),dollars(subtotal),dollars(tax),...fields.map(v=>v.trim())]);
      const orderId=order.rows[0].order_id;
      for (const item of cart.rows) await client.query('INSERT INTO order_items(order_id,book_id,quantity,price_at_purchase) VALUES($1,$2,$3,$4)',[orderId,item.book_id,item.quantity,item.price]);
      await client.query('DELETE FROM cart_items WHERE user_id=$1',[req.session.user.id]);
      return {message:'Order created successfully',orderId,total:dollars(total)};
    });
    res.json(result);
  } catch(e) {
    if (!e.status) console.error('Checkout failed',e.code || 'unknown');
    res.status(e.status || 500).json({error:e.status ? e.message : 'Checkout failed'});
  }
});
module.exports=router;
