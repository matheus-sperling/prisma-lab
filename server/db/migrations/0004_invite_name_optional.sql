-- O nome do convidado passa a vir da Conta do Google quando o convite é usado.
ALTER TABLE invites ALTER COLUMN name DROP NOT NULL;
