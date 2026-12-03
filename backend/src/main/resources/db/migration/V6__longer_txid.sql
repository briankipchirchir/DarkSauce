-- ETH hashes are 66 characters and SOL signatures about 88.
alter table payment_claims alter column txid type varchar(100);
