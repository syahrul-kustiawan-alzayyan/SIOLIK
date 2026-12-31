<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (! Schema::hasTable('dosen') || Schema::hasColumn('dosen', 'jenis')) {
            return;
        }

        Schema::table('dosen', function (Blueprint $table) {
            $table->enum('jenis', ['PENGAMPU', 'ASISTEN'])->default('PENGAMPU')->after('nama');
            $table->index('jenis');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('dosen', function (Blueprint $table) {
            $table->dropIndex(['jenis']);
            $table->dropColumn('jenis');
        });
    }
};
