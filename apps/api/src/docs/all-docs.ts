import { addressDocs } from '../addresses/address.docs.ts';
import { adminDocs } from '../admin/admin.docs.ts';
import { authDocs } from '../auth/auth.docs.ts';
import { cartDocs } from '../cart/cart.docs.ts';
import { deliveryDocs } from '../deliveries/delivery.docs.ts';
import { districtDocs } from '../districts/district.docs.ts';
import { healthDocs } from '../health/health.docs.ts';
import { imageDocs } from '../images/image.docs.ts';
import { menuDocs } from '../menu/menu.docs.ts';
import { orderDocs } from '../orders/order.docs.ts';
import { passwordResetDocs } from '../password-reset/password-reset.docs.ts';
import { paymentDocs } from '../payments/payment.docs.ts';
import { reviewDocs } from '../reviews/review.docs.ts';
import { storeDocs } from '../stores/store.docs.ts';
import type { RouteDoc } from './route-doc.ts';

/** A ordem daqui é a ordem dos grupos na página. */
export const allDocs: RouteDoc[] = [
  ...authDocs,
  ...passwordResetDocs,
  ...districtDocs,
  ...addressDocs,
  ...storeDocs.filter(({ tag }) => tag === 'Lojas'),
  ...menuDocs.filter(({ tag }) => tag === 'Lojas'),
  ...imageDocs,
  ...cartDocs,
  ...orderDocs.filter(({ tag }) => tag === 'Pedidos'),
  ...paymentDocs,
  ...reviewDocs,
  ...storeDocs.filter(({ tag }) => tag !== 'Lojas'),
  ...menuDocs.filter(({ tag }) => tag !== 'Lojas'),
  ...orderDocs.filter(({ tag }) => tag !== 'Pedidos'),
  ...deliveryDocs,
  ...adminDocs,
  ...healthDocs,
];
