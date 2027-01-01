<?php
$page_title = "{{title}}";
$page_description = "{{description}}";
$page_image = "https://dubster.hazelhope.com{{image}}";

$css_files = "<link rel='stylesheet' href='https://dubster.hazelhope.com/assets/styles/blog_main.css?v=20261231'>";
include($_SERVER["DOCUMENT_ROOT"] . "/assets/php/header.php");
?>
{{content}}
<?php
include($_SERVER["DOCUMENT_ROOT"] . "/assets/php/footer.php")
?>