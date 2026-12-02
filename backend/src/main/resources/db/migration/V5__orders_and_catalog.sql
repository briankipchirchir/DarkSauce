-- Subcategories, order statuses for the stock-check flow, refunds, and the full 50-product catalogue.

ALTER TABLE products ADD COLUMN subcategory varchar(40);

ALTER TABLE orders DROP CONSTRAINT orders_status_chk;
ALTER TABLE orders ALTER COLUMN status TYPE varchar(20);
ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'PENDING';
ALTER TABLE orders ADD CONSTRAINT orders_status_chk CHECK (status IN
    ('PENDING', 'COMPLETED', 'CANCELLED', 'ACTION_REQUIRED', 'REFUND_REQUESTED', 'REFUNDED'));
ALTER TABLE orders ADD COLUMN refund_coin varchar(20);
ALTER TABLE orders ADD COLUMN refund_address varchar(200);
ALTER TABLE orders ADD COLUMN note varchar(255);
CREATE INDEX orders_status_idx ON orders (status, created_at);

ALTER TABLE balance_ledger DROP CONSTRAINT ledger_type_chk;
ALTER TABLE balance_ledger ADD CONSTRAINT ledger_type_chk
    CHECK (type IN ('DEPOSIT', 'PURCHASE', 'ADJUSTMENT', 'REFUND'));

-- Existing 12 products: subcategory + the renamed gift cards from data.js
UPDATE products p SET subcategory = v.sub
FROM (VALUES
    (1, 'password-managers'), (2, 'vpn'), (3, 'backup'),
    (4, 'shopping'), (5, 'shopping'), (6, 'shopping'),
    (7, 'network'), (8, 'privacy'),
    (9, 'security-keys'), (10, 'storage'),
    (11, 'setup'), (12, 'audits')
) AS v(id, sub)
WHERE p.id = v.id;

UPDATE products SET name = 'Shopping gift card $25'  WHERE id = 4;
UPDATE products SET name = 'Shopping gift card $50'  WHERE id = 5;
UPDATE products SET name = 'Shopping gift card $100' WHERE id = 6;

INSERT INTO products (id, category_id, subcategory, name, description, price, image, image_fit, stock, badge) VALUES
 (13, 'software',   'password-managers', 'Password manager family plan',    'Six separate vaults with shared folders, for one year.', 59.00,  NULL, 'cover', 50,  NULL),
 (14, 'software',   'password-managers', 'Password manager business, 5 seats', 'Team sharing, admin controls and activity logs.',      119.00, NULL, 'cover', 50,  NULL),
 (15, 'software',   'vpn',               'VPN subscription, 1 month',       'Try it for a month. Up to five devices.',                7.00,   NULL, 'cover', 50,  NULL),
 (16, 'software',   'vpn',               'VPN subscription, 24 months',     'Our lowest monthly price.',                              79.00,  NULL, 'cover', 50,  'Best value'),
 (18, 'software',   'backup',            'Cloud backup 1TB, 1 year',        'Encrypted cloud storage with version history.',          69.00,  NULL, 'cover', 50,  NULL),
 (19, 'software',   'backup',            'Cloud backup 5TB, 1 year',        'Room for whole libraries, with file recovery.',          149.00, NULL, 'cover', 50,  NULL),
 (20, 'software',   'antivirus',         'Antivirus, 1 device, 1 year',     'Real-time protection for one computer.',                 19.00,  NULL, 'cover', 50,  NULL),
 (21, 'software',   'antivirus',         'Antivirus, 5 devices, 1 year',    'Covers computers and phones.',                           39.00,  NULL, 'cover', 50,  'Popular'),
 (22, 'software',   'antivirus',         'Antivirus, 10 devices, 1 year',   'Protection for the whole household.',                    59.00,  NULL, 'cover', 50,  NULL),
 (23, 'gift-cards', 'gaming',            'Gaming gift card $25',            'Credit for games and add-ons.',                          25.00,  '/images/products/gift-25.png',  'cover', 100, NULL),
 (24, 'gift-cards', 'gaming',            'Gaming gift card $50',            'Credit for games and add-ons.',                          50.00,  '/images/products/gift-50.png',  'cover', 100, NULL),
 (25, 'gift-cards', 'gaming',            'Gaming gift card $100',           'Credit for games and add-ons.',                          100.00, '/images/products/gift-100.png', 'cover', 100, NULL),
 (26, 'gift-cards', 'streaming',         'Streaming gift card $15',         'About one month of streaming.',                          15.00,  '/images/products/gift-25.png',  'cover', 100, NULL),
 (27, 'gift-cards', 'streaming',         'Streaming gift card $30',         'About two months of streaming.',                         30.00,  '/images/products/gift-50.png',  'cover', 100, NULL),
 (28, 'gift-cards', 'streaming',         'Streaming gift card $60',         'About four months of streaming.',                        60.00,  '/images/products/gift-100.png', 'cover', 100, NULL),
 (29, 'guides',     'network',           'Router hardening checklist',      'A one-page checklist you can finish in an evening.',     6.00,   NULL, 'cover', 999, NULL),
 (30, 'guides',     'network',           'Wi-Fi security for small offices', 'Guest networks, passwords and device rules.',            14.00,  NULL, 'cover', 999, NULL),
 (31, 'guides',     'privacy',           'Browser privacy settings guide',  'The settings worth changing in every major browser.',    7.00,   NULL, 'cover', 999, NULL),
 (32, 'guides',     'privacy',           'Messaging and email privacy guide', 'Choosing and configuring private communication.',      8.00,   NULL, 'cover', 999, NULL),
 (33, 'guides',     'accounts',          'Two-factor authentication guide', 'Set up 2FA on your important accounts.',                 6.00,   NULL, 'cover', 999, NULL),
 (34, 'guides',     'accounts',          'Account recovery planning guide', 'Make sure you never get locked out for good.',           7.00,   NULL, 'cover', 999, NULL),
 (35, 'guides',     'accounts',          'Spotting phishing: a practical guide', 'Real examples and what to check before you click.', 9.00,   NULL, 'cover', 999, NULL),
 (36, 'hardware',   'security-keys',     'Security key, USB-C and NFC',     'Works with computers and phones.',                       59.00,  NULL, 'cover', 20,  'New'),
 (37, 'hardware',   'security-keys',     'Security key 2-pack',             'One to use, one safely stored as backup.',               79.00,  NULL, 'cover', 20,  NULL),
 (38, 'hardware',   'storage',           'Encrypted USB drive 128GB',       'More room, same PIN-pad protection.',                    55.00,  NULL, 'cover', 15,  NULL),
 (39, 'hardware',   'storage',           'Encrypted portable SSD 1TB',      'Fast external drive with hardware encryption.',          119.00, NULL, 'cover', 10,  NULL),
 (40, 'hardware',   'network-gear',      'Secure Wi-Fi router, WPA3',       'Modern encryption and automatic updates.',               89.00,  NULL, 'cover', 12,  NULL),
 (41, 'hardware',   'network-gear',      'Hardware firewall appliance',     'Small-office firewall with a simple dashboard.',         149.00, NULL, 'cover', 8,   NULL),
 (42, 'hardware',   'accessories',       'Webcam cover, 3-pack',            'Slide covers that fit laptops and monitors.',            8.00,   NULL, 'cover', 200, NULL),
 (43, 'hardware',   'accessories',       'Privacy screen filter, 15 inch',  'Keeps your screen readable only from the front.',        25.00,  NULL, 'cover', 40,  NULL),
 (44, 'services',   'setup',             'Password manager migration help', 'We move your logins across and clean up duplicates.',    40.00,  NULL, 'cover', 10,  NULL),
 (45, 'services',   'setup',             'Device hardening session',        'We secure one computer or phone with you, live.',        75.00,  NULL, 'cover', 10,  NULL),
 (46, 'services',   'audits',            'Home network audit',              'We review your router, devices and settings.',           120.00, NULL, 'cover', 8,   NULL),
 (47, 'services',   'audits',            'Small business security audit',   'A full review with a prioritised action plan.',          250.00, NULL, 'cover', 5,   NULL),
 (48, 'services',   'support',           'Monthly support plan',            'Email support for security questions, one month.',       30.00,  NULL, 'cover', 25,  NULL),
 (49, 'services',   'support',           'Priority support, 3 months',      'Faster replies and one video call per month.',           90.00,  NULL, 'cover', 15,  NULL),
 (50, 'services',   'support',           'Account recovery assistance',     'Help working through locked-out account recovery.',      55.00,  NULL, 'cover', 10,  NULL);

SELECT setval(pg_get_serial_sequence('products', 'id'), (SELECT max(id) FROM products));
