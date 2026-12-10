-- ============================================================================
-- Knight AI (K.I.T.T. Cockpit) — Script SQL Completo (MySQL 8+ / MariaDB)
-- Host: localhost | Banco de Dados: Kit | Usuário: Romildo
-- ============================================================================

-- 1. Criação do Banco de Dados
CREATE DATABASE IF NOT EXISTS `Kit`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- 2. Criação do Usuário e Concessão de Privilégios
-- Substitua <DEFINA_SUA_SENHA_FORTE> pela sua senha do banco antes de executar.
CREATE USER IF NOT EXISTS 'Romildo'@'localhost'
  IDENTIFIED BY '<DEFINA_SUA_SENHA_FORTE>';

GRANT ALL PRIVILEGES ON `Kit`.* TO 'Romildo'@'localhost';
FLUSH PRIVILEGES;

USE `Kit`;

-- 3. Tabela de Usuários (Cadastro, Código de Acesso 6 dígitos, Status e Validade 12 meses)
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(190) NOT NULL,
  `phone` VARCHAR(40) NOT NULL,
  `access_code` CHAR(6) NOT NULL COMMENT 'Código numérico de 6 dígitos gerado no cadastro',
  `status` ENUM('pendente', 'pago') NOT NULL DEFAULT 'pendente',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` DATETIME NOT NULL COMMENT 'Validade padrão de 12 meses a partir do cadastro',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_access_code` (`access_code`),
  KEY `idx_users_status` (`status`),
  KEY `idx_users_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Tabela de Administradores (Login e Hash Seguro de Senha)
CREATE TABLE IF NOT EXISTS `admins` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(120) NOT NULL,
  `display_name` VARCHAR(120) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'Hash scrypt/bcrypt com salt',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admins_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Tabela de Galeria Individual de Fotos e Vídeos (Multiusuário)
CREATE TABLE IF NOT EXISTS `user_media` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `media_type` ENUM('photo', 'video') NOT NULL,
  `mime_type` VARCHAR(80) NOT NULL,
  `file_path` VARCHAR(255) NOT NULL,
  `formatted_date_time` VARCHAR(32) NOT NULL,
  `camera_label` VARCHAR(150) NOT NULL,
  `duration_sec` INT UNSIGNED NULL,
  `file_size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_media_user_created` (`user_id`, `created_at` DESC),
  CONSTRAINT `fk_user_media_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Tabela de Preferências de Voz por Usuário
CREATE TABLE IF NOT EXISTS `user_voice_settings` (
  `user_id` BIGINT UNSIGNED NOT NULL,
  `selected_profile_id` VARCHAR(80) NOT NULL DEFAULT 'fish_kitt_default',
  `custom_fish_reference_id` VARCHAR(120) NOT NULL DEFAULT '',
  `fish_audio_model` VARCHAR(40) NOT NULL DEFAULT 's3-pro',
  `selected_system_voice_name` VARCHAR(190) NULL,
  `is_muted` TINYINT(1) NOT NULL DEFAULT 0,
  `echo_level` DECIMAL(4,2) NOT NULL DEFAULT 0.25,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_voice_settings_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Tabela de Sessões Autenticadas (Usuário e Admin)
CREATE TABLE IF NOT EXISTS `sessions` (
  `token_hash` CHAR(64) NOT NULL,
  `role` ENUM('user', 'admin') NOT NULL,
  `subject_id` BIGINT UNSIGNED NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_hash`),
  KEY `idx_sessions_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
