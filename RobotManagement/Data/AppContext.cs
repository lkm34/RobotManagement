using Microsoft.EntityFrameworkCore;
using RobotManagement.Models;

namespace RobotManagement.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options)
        : base(options)
    {
    }

    public DbSet<Robot> Robots => Set<Robot>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Robot>()
            .Property(r => r.ModelType)
            .HasConversion<string>()
            .HasMaxLength(1)
            .HasDefaultValue(RobotModelType.A);
    }
}
