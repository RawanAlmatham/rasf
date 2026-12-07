/*!40101 SET NAMES utf8mb4 */;
-- جدول العملاء
CREATE TABLE `customers` (
  `id` INT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL COMMENT 'اسم العميل',
  `city` VARCHAR(50)
) DEFAULT CHARSET=utf8mb4;

INSERT INTO `customers` VALUES (1,'محمد القحطاني','الرياض'),(2,'Sara Ahmed','جدة'),(3,'فاطمة','الدمام');
SELECT * FROM customers WHERE name LIKE '%أحمد%' AND city = 'جدة'; -- بحث بالاسم
