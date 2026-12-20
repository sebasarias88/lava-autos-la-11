# Especificación — Lava Autos La 11

## Problema
El dueño anota cada vehículo en papel (placa, nombre, teléfono, clave del control, tipo, valor, lavador) y al final del día suma a mano lo de cada lavador (trabajan al 50 %), incluso los trabajos compartidos ("140.000 : 2"). El sistema hace esas cuentas solo.

## Roles
- **Dueño** (usuario + contraseña): acceso a todo.
- **Lavadores** (usuario + PIN de 4–6 números, sesión de 60 días en su celular): registran vehículos, los mueven de estado, ven el patio y su propia plata. No ven ganancias del negocio ni lo de los demás.

## Funciones
- **Registrar vehículo**: placa (autocompleta cliente, celular, marca y clave del control si ya vino), tipo (carro / camioneta / moto), uno o varios servicios del catálogo, uno o varios lavadores (reparto en partes iguales; el dueño puede repartir distinto), valor acordado opcional, nota y fotos de llegada. Funciona **sin internet**: queda en el celular y se sube solo.
- **Estados**: en espera → lavando → listo → entregado. Al marcar listo se avisa al dueño (push) y se puede escribir al cliente por WhatsApp.
- **Cobrar** (solo el dueño, porque él recibe la plata): efectivo o transferencia.
- **Lavadores**: porcentaje propio (se guarda en cada servicio, cambiarlo no altera lo hecho), frecuencia de pago (diario, cada 2/3 días, semanal, quincenal o acumulado), activar/desactivar, cambiar PIN.
- **Pagos**: saldo pendiente de cada lavador, aviso "toca pagar", adelantos que se descuentan solos, historial y deshacer un pago.
- **Corrección**: el lavador puede editar o anular lo que registró durante N minutos (ajustable); después solo el dueño. Todo queda en **Actividad**.
- **Clientes**: historial por placa y cliente, recordatorios por WhatsApp a quienes no vienen hace N días, fidelidad opcional (cada N lavadas).
- **Inventario**: productos con mínimo y alerta, compras (opcionalmente como gasto), entregas a lavadores (opcionalmente descontadas como adelanto), usos y ajustes.
- **Gastos** por categoría y **Reportes** por periodo: ingresos, pago a lavadores, gastos, ganancia neta, por día, por lavador, por servicio, por hora; exportar a Excel (CSV).
- **Fotos** de llegada y salida, optimizadas en el celular (~150 KB), guardadas en KV, borrado automático a los N días salvo las protegidas (reclamos).
- **Almacenamiento**: uso de la base de datos y de fotos, y limpieza.
- **Notificaciones push**: nuevo vehículo, vehículo listo, cierre del día (7 p. m.), a quién toca pagar y productos por acabarse (7 a. m.); al lavador cuando le pagan.
- PWA instalable, sin internet, mobile-first.
