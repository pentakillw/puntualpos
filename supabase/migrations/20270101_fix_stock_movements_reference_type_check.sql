-- Allow 'ajuste', 'devolucion', and 'cancelacion' in stock_movements.reference_type
-- Required by rpc_upsert_product_full and rpc_adjust_stock which insert 'ajuste' movements.
ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_reference_type_check;

ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_reference_type_check
  CHECK (reference_type IN (
    'venta',
    'compra',
    'traspaso',
    'conteo',
    'entrada',
    'salida',
    'fabricacion',
    'ajuste',
    'devolucion',
    'cancelacion'
  ));
